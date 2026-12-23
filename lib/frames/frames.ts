import { fabric } from 'fabric'
import type { Layer } from '@/types'
import {
  boxCenter,
  boxContainsBox,
  boxContainsPoint,
  boxesOverlap,
  getSceneBox,
  moveInScene,
  type SceneBox,
} from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { chosenColorData } from '../editor/chosenColor'
import { getLayerTree } from '../editor/layerTree'
import { FRAME_FILL, FRAME_STROKE, type Theme } from '../editor/palette'
import type { FrameLayout } from './frameTypes'

export const DEFAULT_LAYOUT: FrameLayout = {
  direction: 'row',
  gap: 16,
  padding: 24,
  align: 'start',
}
const FRAME_RADIUS = 2

export const isFrame = (obj: fabric.Object | null | undefined): obj is fabric.Rect =>
  obj?.data?.type === 'frame'

export const createFrame = (box: SceneBox, name: string, theme: Theme): fabric.Rect =>
  new fabric.Rect({
    left: box.left,
    top: box.top,
    width: box.width,
    height: box.height,
    fill: FRAME_FILL[theme],
    stroke: FRAME_STROKE[theme],
    strokeWidth: 1,
    rx: FRAME_RADIUS,
    ry: FRAME_RADIUS,
    lockRotation: true,
    data: {
      id: crypto.randomUUID(),
      type: 'frame',
      name,
      ...chosenColorData('fill', FRAME_FILL[theme], theme),
      ...chosenColorData('stroke', FRAME_STROKE[theme], theme),
    },
  })

const collectObjectIds = (layers: Layer[], parentId: string, into: Set<string>): Set<string> => {
  layers.forEach((l) => {
    if (l.parentId !== parentId) return
    into.add(l.objectId)
    collectObjectIds(layers, l.id, into)
  })
  return into
}

// objects のうち、フレームに属する要素（背面から順）。所属はレイヤーの親子関係で決まる
export const pickFrameMembers = (
  objects: fabric.Object[],
  layers: Layer[],
  frame: fabric.Object
): fabric.Object[] => {
  const layer = layers.find((l) => l.objectId === frame.data?.id)
  if (!layer) return []
  const ids = collectObjectIds(layers, layer.id, new Set())
  return objects.filter((o) => !!o.data?.id && ids.has(o.data.id))
}

export const getFrameMembers = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  frame: fabric.Object
): fabric.Object[] => pickFrameMembers(canvas.getObjects(), layers, frame)

// 選択にフレームが含まれるとき、その中身も合わせて返す（複製・コピー・削除・重なり順に使う）
export const withFrameMembers = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  roots: fabric.Object[]
): fabric.Object[] => {
  const all = new Set(roots)
  roots.filter(isFrame).forEach((frame) => {
    getFrameMembers(canvas, layers, frame).forEach((o) => all.add(o))
  })
  return all.size === roots.length ? roots : canvas.getObjects().filter((o) => all.has(o))
}

// 新しいフレームを入れる重なり順。先に置いてある要素を隠さないよう奥に敷くが、
// 重なっているフレームや、フレームより大きな要素（背景など）よりは手前にする
export const getFrameIndex = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  frame: fabric.Object,
  members: fabric.Object[]
): number => {
  const objects = canvas.getObjects()
  if (members.length > 0) return objects.indexOf(members[0])
  const box = getSceneBox(frame)
  const beneath = objects.flatMap((o) => {
    if (!isFrame(o)) return boxContainsBox(getSceneBox(o), box) ? [o] : []
    return boxesOverlap(getSceneBox(o), box) ? [o, ...getFrameMembers(canvas, layers, o)] : []
  })
  return Math.max(-1, ...beneath.map((o) => objects.indexOf(o))) + 1
}

// 対象にするフレームの絞り込み（部品の編集中は、編集のために広げたものだけにする）
type FrameFilter = (frame: fabric.Object) => boolean
const anyFrame: FrameFilter = () => true

// 指定した位置にある、いちばん手前のフレーム
export const frameAt = (
  canvas: fabric.StaticCanvas,
  point: Point2D,
  isTarget = anyFrame
): fabric.Rect | null => {
  const frames = canvas.getObjects().filter(isFrame)
  return (
    [...frames]
      .reverse()
      .find((f) => f.visible !== false && isTarget(f) && boxContainsPoint(getSceneBox(f), point)) ??
    null
  )
}

// 要素の現在位置から、所属すべきフレームのレイヤーIDを求める（どのフレームの上でもなければ null）
export const frameLayerIdFor = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  obj: fabric.Object,
  isTarget = anyFrame
): string | null => {
  if (isFrame(obj)) return null
  const box = getSceneBox(obj)
  const frame = frameAt(canvas, boxCenter(box), isTarget)
  if (!frame) return null
  // フレームより大きな要素（背景など）は、上に重なっていても中には入れない
  const area = getSceneBox(frame)
  if (box.width > area.width || box.height > area.height) return null
  return layers.find((l) => l.objectId === frame.data?.id)?.id ?? null
}

// いま離したら、要素が入る親のレイヤーID
export const settledParentIdFor = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  obj: fabric.Object,
  isTarget = anyFrame
): string | null => {
  const { byId } = getLayerTree(layers)
  const layer = layers.find((l) => l.objectId === obj.data?.id)
  const parent = layer?.parentId ? byId.get(layer.parentId) : undefined
  // フォルダやグループに入れた要素は、利用者が決めた所属を優先する
  if (parent && parent.type !== 'SECTION') return parent.id
  return frameLayerIdFor(canvas, layers, obj, isTarget)
}

// 一緒に動かしている要素の、離したら入る親を求める関数を作る。自動で並べるフレームに入るかどうかは、
// つかんでいるもの（lead）で決める。要素ごとに決めると、片方だけが入ったり、外へ落ちたりする
export const createDropParents = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  lead: fabric.Object | undefined,
  isTarget = anyFrame
): ((obj: fabric.Object) => string | null) => {
  const { byId } = getLayerTree(layers)
  const isInFolder = (obj: fabric.Object): boolean => {
    const layer = layers.find((l) => l.objectId === obj.data?.id)
    const parent = layer?.parentId ? byId.get(layer.parentId) : undefined
    return !!parent && parent.type !== 'SECTION'
  }
  const layoutIds = new Set(
    canvas.getObjects().flatMap((o) => (isFrame(o) && o.data?.layout ? (o.data.id ?? []) : []))
  )
  const isLaidOut = (id: string | null): boolean =>
    layoutIds.has(byId.get(id ?? '')?.objectId ?? '')
  const parentOf = (obj: fabric.Object) => settledParentIdFor(canvas, layers, obj, isTarget)
  if (!lead || isInFolder(lead)) return parentOf
  const shared = parentOf(lead)
  return (obj) => {
    const own = parentOf(obj)
    return !isInFolder(obj) && (isLaidOut(shared) || isLaidOut(own)) ? shared : own
  }
}

// 選択と一緒に動かす要素。選択中のフレームの中身のうち、それ自体は選ばれていないもの
export const getFollowers = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  roots: fabric.Object[]
): fabric.Object[] => {
  if (!roots.some(isFrame)) return []
  const selected = new Set(roots)
  return withFrameMembers(canvas, layers, roots).filter((o) => !selected.has(o))
}

// 要素を動かす。フレームなら中身も一緒に動かす（別に動かす要素は skip で除く）
export const moveWithMembers = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  obj: fabric.Object,
  dx: number,
  dy: number,
  skip: Set<fabric.Object> = new Set()
): void =>
  [obj, ...getFollowers(canvas, layers, [obj]).filter((o) => !skip.has(o))].forEach((o) =>
    moveInScene(o, dx, dy)
  )
