import { fabric } from 'fabric'
import type { Layer } from '@/types'
import {
  boxCenter,
  boxContainsBox,
  boxContainsPoint,
  boxesOverlap,
  getSceneBox,
  moveInScene,
  unionBoxes,
  type SceneBox,
} from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { isConnector } from '../connectors/connectors'
import { FRAME_FILL, FRAME_STROKE, type Theme } from '../editor/palette'
import { getOpenContents } from '../groups/groupEditing'
import type { FrameLayout } from './frameTypes'

export const DEFAULT_LAYOUT: FrameLayout = {
  direction: 'row',
  gap: 16,
  padding: 24,
  align: 'start',
}
const FRAME_RADIUS = 2
const LAYOUT_EPSILON = 0.01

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
      baseFill: FRAME_FILL[theme],
      baseStroke: FRAME_STROKE[theme],
      baseTheme: theme,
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

// フレームに属する要素（背面から順）。所属はレイヤーの親子関係で決まる
export const getFrameMembers = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  frame: fabric.Object
): fabric.Object[] => {
  const layer = layers.find((l) => l.objectId === frame.data?.id)
  if (!layer) return []
  const ids = collectObjectIds(layers, layer.id, new Set())
  return canvas.getObjects().filter((o) => !!o.data?.id && ids.has(o.data.id))
}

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

// 指定した位置にある、いちばん手前のフレーム
export const frameAt = (canvas: fabric.StaticCanvas, point: Point2D): fabric.Rect | null => {
  const frames = canvas.getObjects().filter(isFrame)
  return (
    [...frames]
      .reverse()
      .find((f) => f.visible !== false && boxContainsPoint(getSceneBox(f), point)) ?? null
  )
}

// 要素の現在位置から、所属すべきフレームのレイヤーIDを求める（どのフレームの上でもなければ null）
export const frameLayerIdFor = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  obj: fabric.Object
): string | null => {
  if (isFrame(obj)) return null
  const box = getSceneBox(obj)
  const frame = frameAt(canvas, boxCenter(box))
  if (!frame) return null
  // フレームより大きな要素（背景など）は、上に重なっていても中には入れない
  const area = getSceneBox(frame)
  if (box.width > area.width || box.height > area.height) return null
  return layers.find((l) => l.objectId === frame.data?.id)?.id ?? null
}

// 奥にあった要素をフレームに入れたとき、後ろに隠れて見えなくならないよう、中身のいちばん手前へ出す
export const raiseIntoFrames = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  entered: fabric.Object[]
): void => {
  const indexOf = (obj: fabric.Object) => canvas.getObjects().indexOf(obj)
  canvas
    .getObjects()
    .filter(isFrame)
    .forEach((frame) => {
      const members = getFrameMembers(canvas, layers, frame)
      members
        .filter((o) => entered.includes(o) && indexOf(o) < indexOf(frame))
        .forEach((o) => canvas.moveTo(o, Math.max(...[frame, ...members].map(indexOf))))
    })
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

interface LayoutItem {
  objects: fabric.Object[]
  box: SceneBox
}

// 並べる単位。中を編集しているグループは、出してある中身をまとめて1つとして扱う
const getLayoutItems = (canvas: fabric.StaticCanvas, members: fabric.Object[]): LayoutItem[] => {
  const opened = new Set(getOpenContents(canvas))
  const contents = members.filter((o) => opened.has(o))
  const items = members
    .filter((o) => !opened.has(o) && o.visible !== false && !isConnector(o))
    .map((o) => ({ objects: [o], box: getSceneBox(o) }))
  if (contents.length > 0) {
    items.push({ objects: contents, box: unionBoxes(contents.map(getSceneBox)) })
  }
  return items
}

// フレームの設定に従って中身を並べ、枠の大きさを中身に合わせる。動いたら true
export const applyFrameLayout = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  frame: fabric.Object
): boolean => {
  const layout = frame.data?.layout
  if (!layout) return false
  const isRow = layout.direction === 'row'
  const items = getLayoutItems(canvas, getFrameMembers(canvas, layers, frame))
  if (items.length === 0) return false
  const along = (b: SceneBox) => (isRow ? b.left + b.width / 2 : b.top + b.height / 2)
  items.sort((a, b) => along(a.box) - along(b.box))

  const outer = getSceneBox(frame)
  const cross = Math.max(...items.map(({ box }) => (isRow ? box.height : box.width)))
  let isChanged = false
  let cursor = (isRow ? outer.left : outer.top) + layout.padding
  items.forEach(({ objects, box }) => {
    const slack = cross - (isRow ? box.height : box.width)
    const shift = { start: 0, center: slack / 2, end: slack }[layout.align]
    const across = (isRow ? outer.top : outer.left) + layout.padding + shift
    const dx = (isRow ? cursor : across) - box.left
    const dy = (isRow ? across : cursor) - box.top
    if (Math.abs(dx) > LAYOUT_EPSILON || Math.abs(dy) > LAYOUT_EPSILON) {
      objects.forEach((o) => moveInScene(o, dx, dy))
      isChanged = true
    }
    cursor += (isRow ? box.width : box.height) + layout.gap
  })
  const length = cursor - layout.gap + layout.padding - (isRow ? outer.left : outer.top)
  const breadth = cross + layout.padding * 2
  const stroke = frame.strokeWidth ?? 0
  const width = (isRow ? length : breadth) - stroke
  const height = (isRow ? breadth : length) - stroke
  if (
    Math.abs((frame.width ?? 0) - width) > LAYOUT_EPSILON ||
    Math.abs((frame.height ?? 0) - height) > LAYOUT_EPSILON
  ) {
    frame.set({ width, height, scaleX: 1, scaleY: 1 })
    frame.setCoords()
    isChanged = true
  }
  return isChanged
}

export const applyAllFrameLayouts = (canvas: fabric.StaticCanvas, layers: Layer[]): boolean =>
  canvas
    .getObjects()
    .filter((o) => isFrame(o) && !!o.data?.layout)
    .map((frame) => applyFrameLayout(canvas, layers, frame))
    .some(Boolean)
