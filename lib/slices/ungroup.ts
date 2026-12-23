import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { isInstance } from '../components/nodePaths'
import { relinkConnectors, relinkToNearest } from '../connectors/connectors'
import { createLayersFor } from '../editor/layerFactory'
import { getFrameMembers, isFrame } from '../frames/frames'
import type { GetStore, SetStore } from './componentHelpers'

// グループやフレームの入れ物だけをなくして、中身を同じ所・同じ重なりのまま残す

// ほどける入れ物か。ロックしたものは、先にロックを解除してもらう
export const isUngroupable = (obj: fabric.Object): boolean =>
  obj.selectable !== false && (isFrame(obj) || (obj.type === 'group' && !isInstance(obj)))

// 入れ物のレイヤーを、中身に置き換える
const releaseLayers = (layers: Layer[], container: Layer | undefined): Layer[] => {
  if (!container) return layers
  const { id, parentId } = container
  const isInside = (l: Layer) => l.parentId === id
  const released = layers.filter(isInside).map((l) => ({ ...l, parentId }))
  return layers.flatMap((l) => (l === container ? released : isInside(l) ? [] : [l]))
}

const dissolveGroup = (
  get: GetStore,
  set: SetStore,
  canvas: fabric.Canvas,
  group: fabric.Group
): fabric.Object[] => {
  const index = canvas.getObjects().indexOf(group)
  const items = [...group.getObjects()]
  // destroy が子の座標・回転・拡大率を絶対値へ戻す（独自計算は二重適用でズレるため使わない）
  group.destroy()
  canvas.remove(group)

  const { layers, components } = get()
  const groupLayer = layers.find((l) => l.objectId === group.data?.id)
  const known = new Map(layers.map((l) => [l.objectId, l]))
  const created = items.reduce<Layer[]>((made, item) => {
    const isFree = !known.get(item.data?.id ?? '')?.locked
    item.set({ selectable: isFree, evented: isFree })
    if (known.has(item.data?.id ?? '')) return made
    const existing = [...made, ...layers]
    const { parentId } = groupLayer ?? {}
    return [...createLayersFor(item, { parentId, existing, components }), ...made]
  }, [])
  // 書き込みをまとめたグループなら、中の書き込みも、グループが載っていた要素に載せる
  const { markOf } = group.data ?? {}
  items.forEach((item, i) => {
    if (markOf) item.data = { ...item.data, markOf }
    canvas.insertAt(item, index + i, false)
  })
  relinkToNearest(canvas, group.data?.id ?? '', items)
  set({ layers: [...created, ...releaseLayers(layers, groupLayer)] })
  return items
}

const dissolveFrame = (
  get: GetStore,
  set: SetStore,
  canvas: fabric.Canvas,
  frame: fabric.Object
): fabric.Object[] => {
  const { layers } = get()
  const members = getFrameMembers(canvas, layers, frame)
  canvas.remove(frame)
  set({
    layers: releaseLayers(
      layers,
      layers.find((l) => l.objectId === frame.data?.id)
    ),
  })
  return members
}

// roots のうち isTarget のものをほどき、残った要素（中身と、そのままのもの）を返す
export const dissolveContainers = (
  get: GetStore,
  set: SetStore,
  canvas: fabric.Canvas,
  roots: fabric.Object[],
  isTarget: (obj: fabric.Object) => boolean
): fabric.Object[] => {
  const containers = roots.filter(isTarget)
  // フレームと、その中のグループを一緒に選んでいることがある。先にグループをほどくと、
  // フレームの中身を集めるときには、中から出た要素になっている
  const parts = containers
    .filter((o) => !isFrame(o))
    .flatMap((o) => dissolveGroup(get, set, canvas, o as fabric.Group))
  const members = containers.filter(isFrame).flatMap((o) => dissolveFrame(get, set, canvas, o))
  // つなぎ替える先の無い線は、つながりを外してその場に残す
  relinkConnectors(canvas, new Set(containers.flatMap((o) => o.data?.id ?? [])))
  get().syncLayerOrder()
  // フレームから出したものは、動かしたときと同じく、下にある別のフレームに入る
  get().settleFrames(members)
  const kept = roots.filter((o) => !containers.includes(o))
  return [...new Set([...kept, ...parts, ...members])]
}
