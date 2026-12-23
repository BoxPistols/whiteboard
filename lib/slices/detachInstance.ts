import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import type { CanvasStore } from '../store'
import { assignIds } from '../components/nodePaths'
import { handDownChanges, releaseInstance } from '../components/releaseInstance'
import { restoreNodes } from '../components/restoreNodes'
import { relinkConnectors } from '../connectors/connectors'
import { createLayersFor } from '../editor/layerFactory'
import { ancestorsOf, getLayerTree } from '../editor/layerTree'
import type { GetStore, SetStore } from './componentHelpers'

const childrenOf = (instance: fabric.Object): fabric.Object[] =>
  (instance as fabric.Group).getObjects()

const replaceLayer = (set: SetStore, layer: Layer | undefined, created: Layer[]): void =>
  set(({ layers }) => ({
    layers: layer ? layers.flatMap((l) => (l === layer ? created : [l])) : [...created, ...layers],
  }))

// 中にあったフレームを、ボードのフレームに戻せるか。
// フレームは傾けられず、グループや別のフレームの中にも入れられない
const canHoldFrames = (
  instance: fabric.Object,
  layer: Layer | undefined,
  { layers, openGroupIds }: CanvasStore
): boolean => {
  const { angle = 0, flipX, flipY, opacity = 1 } = instance
  if (openGroupIds.length > 0 || angle % 360 !== 0 || flipX || flipY || opacity !== 1) return false
  return !layer || ancestorsOf(getLayerTree(layers), layer).every((l) => l.type === 'FRAME')
}

// 置いていたときの見た目のまま並ぶよう、並べ方を直す。大きさを決めて置いたものは、
// 伸び縮みした間隔を並べ方では表せないため、並べ方だけをやめる
const keepLook = (item: fabric.Object, { size, styleScale = 1 }: fabric.Object['data'] = {}) => {
  const { frame, ...data } = item.data ?? {}
  if (!frame) return
  const { layout, members } = frame
  const scaled = layout && {
    ...layout,
    gap: layout.gap * styleScale,
    padding: layout.padding * styleScale,
  }
  item.data = { ...data, frame: { members, ...(scaled && !size && { layout: scaled }) } }
}

// 中身を、ばらばらの要素としてボードに出す。選ぶ要素（フレームの中身でないもの）を返す
const spreadContents = (
  get: GetStore,
  set: SetStore,
  canvas: fabric.Canvas,
  instance: fabric.Object,
  layer: Layer | undefined
): fabric.Object[] => {
  handDownChanges(instance)
  const index = canvas.getObjects().indexOf(instance)
  const items = [...childrenOf(instance)]
  ;(instance as fabric.Group).destroy()
  items.forEach((item) => delete item.group)
  canvas.remove(instance)
  assignIds(items)
  items.forEach((item) => keepLook(item, instance.data))
  const members = new Set(items.flatMap((item) => item.data?.frame?.members ?? []))
  const tops = items.filter((item) => !members.has(item.data?.id ?? ''))
  // 中身がフレーム1つなら、そのフレームが、置いてあった部品の名前と、つながっていた線を引き継ぐ
  const [heir] = tops.length === 1 ? tops : []
  if (heir) heir.data = { ...heir.data, name: layer?.name }
  const { layers, components } = get()
  replaceLayer(set, layer, restoreNodes(items, { layers, components, parentId: layer?.parentId }))
  items.forEach((item, i) => canvas.insertAt(item, index + i, false))
  relinkConnectors(canvas, new Set([instance.data?.id ?? '']), heir?.data?.id)
  return tops
}

// 置いた部品を、元の部品とつながりのない要素にする。フレームを含むものは、フレームのままボードに出し、
// 含まないものや、フレームを置けない所にあるものは、グループにする。選ぶ要素を返す
export const detachInstance = (
  get: GetStore,
  set: SetStore,
  canvas: fabric.Canvas,
  instance: fabric.Object
): fabric.Object[] => {
  const layer = get().layers.find((l) => l.objectId === instance.data?.id)
  const hasFrame = childrenOf(instance).some(({ data }) => !!data?.frame)
  if (hasFrame && canHoldFrames(instance, layer, get())) {
    return spreadContents(get, set, canvas, instance, layer)
  }
  releaseInstance(instance)
  const { layers, components } = get()
  const { name, parentId } = layer ?? {}
  replaceLayer(
    set,
    layer,
    createLayersFor(instance, { name, parentId, existing: layers, components })
  )
  return [instance]
}
