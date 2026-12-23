import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { isConnector } from '../connectors/connectors'
import { boxContainsBox, getSceneBox, moveInScene, unionBoxes } from '../geometry/absolute'
import { isLinearObject, type Point2D } from '../geometry/linear'
import { getOpenContents, getOpenGroupIds } from '../groups/groupEditing'
import {
  arrange,
  findLayoutIndex,
  guessDirection,
  isShifted,
  shiftUnder,
  sortItems,
  sortMovedItems,
  type LayoutItem,
  type MovedItems,
} from './frameLayout'
import type { FrameLayout, LayoutDirection } from './frameTypes'
import { getFrameMembers, isFrame } from './frames'

// ボードのフレームの中を、自動で並べる。順はフレームが覚えていて（data.layoutOrder）、
// 利用者が並べ替えたときだけ変わる

interface BoardItem extends LayoutItem {
  objects: fabric.Object[]
}

const NONE: MovedItems = { ids: new Set() }

const idsOf = (objects: fabric.Object[]): Set<string> =>
  new Set(objects.flatMap((o) => o.data?.id ?? []))

// つなぐ線と、要素の上に描いた線は、並べない
const isArranged = (obj: fabric.Object): boolean => !isConnector(obj) && !obj.data?.isLoose

// 並べる単位。中を編集しているグループは、出してある中身をまとめて、元のグループ1つとして扱う
const readItems = (canvas: fabric.StaticCanvas, members: fabric.Object[]): BoardItem[] => {
  const opened = new Set(getOpenContents(canvas))
  const contents = members.filter((o) => opened.has(o))
  const items = members
    .filter((o) => !opened.has(o) && isArranged(o))
    .map((o) => ({
      id: o.data?.id ?? '',
      objects: [o],
      box: getSceneBox(o),
      isHidden: o.visible === false,
    }))
  if (contents.length === 0) return items
  const [groupId = ''] = getOpenGroupIds(canvas)
  const box = unionBoxes(contents.map(getSceneBox))
  return [...items, { id: groupId, objects: contents, box, isHidden: false }]
}

// 並べる順に返す
const readSortedItems = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  frame: fabric.Object,
  layout: FrameLayout,
  moved = NONE
): BoardItem[] =>
  sortMovedItems(
    layout,
    readItems(canvas, getFrameMembers(canvas, layers, frame)),
    frame.data?.layoutOrder,
    moved
  )

const rememberOrder = (frame: fabric.Object, layoutOrder: string[]): void => {
  const current = frame.data?.layoutOrder
  if (current?.length === layoutOrder.length && current.every((id, i) => id === layoutOrder[i])) {
    return
  }
  frame.data = { ...frame.data, layoutOrder }
}

// 枠の大きさ（線の太さも含む）を変える。左上は動かさない。変わったら true
export const setFrameSize = (
  frame: fabric.Object,
  size: { width: number; height: number }
): boolean => {
  const stroke = frame.strokeWidth ?? 0
  const width = size.width - stroke
  const height = size.height - stroke
  const change = { x: width - (frame.width ?? 0), y: height - (frame.height ?? 0) }
  if (!isShifted(change)) return false
  frame.set({ width, height, scaleX: 1, scaleY: 1 })
  frame.setCoords()
  return true
}

// フレームの設定に従って中身を並べ、枠の大きさを中身に合わせる。動いたら true
const applyFrameLayout = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  frame: fabric.Object,
  moved: MovedItems
): boolean => {
  const layout = frame.data?.layout
  if (!layout) return false
  const sorted = readSortedItems(canvas, layers, frame, layout, moved)
  rememberOrder(
    frame,
    sorted.map(({ id }) => id)
  )
  const items = sorted.filter(({ isHidden }) => !isHidden)
  if (items.length === 0) return false
  const boxes = items.map(({ box }) => box)
  const { shifts, ...size } = arrange(layout, getSceneBox(frame), boxes)
  getFrameMembers(canvas, layers, frame)
    .filter((o) => o.data?.isLoose)
    .forEach((mark) => {
      const shift = shiftUnder(getSceneBox(mark), boxes, shifts)
      if (shift && isShifted(shift)) moveInScene(mark, shift.x, shift.y)
    })
  let isMoved = false
  items.forEach(({ objects }, i) => {
    const shift = shifts[i]
    if (!isShifted(shift)) return
    objects.forEach((o) => moveInScene(o, shift.x, shift.y))
    isMoved = true
  })
  return setFrameSize(frame, size) || isMoved
}

interface LayoutOptions {
  // 対象にするフレームの絞り込み
  isTarget?: (frame: fabric.Object) => boolean
  // ドラッグして動かしたもの。離した所の位置で、並びに入れ直す
  moved?: fabric.Object[]
  // そのうち、つかんで動かしたもの
  lead?: fabric.Object
}

export const applyAllFrameLayouts = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  { isTarget = () => true, moved = [], lead }: LayoutOptions = {}
): boolean => {
  const movedItems = { ids: idsOf(moved), leadId: lead?.data?.id }
  return canvas
    .getObjects()
    .filter((o) => isFrame(o) && !!o.data?.layout && isTarget(o))
    .map((frame) => applyFrameLayout(canvas, layers, frame, movedItems))
    .some(Boolean)
}

// 要素の置き方から、フレームの中を横と縦のどちらに並べるかを決める
export const guessLayoutDirection = (objects: fabric.Object[]): LayoutDirection =>
  guessDirection(objects.filter((o) => o.visible !== false && isArranged(o)).map(getSceneBox))

// 並べる要素の上に描いた下線や書き込みに、描いた所に残す印を付ける。並べると、要素の間へ飛んでしまう
export const keepMarksInPlace = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  drawn: fabric.Object[]
): void => {
  const marks = drawn.filter((o) => (isLinearObject(o) || o.type === 'path') && isArranged(o))
  if (marks.length === 0) return
  const frames = canvas.getObjects().filter((o) => isFrame(o) && !!o.data?.layout)
  marks.forEach((mark) => {
    const box = getSceneBox(mark)
    const members = frames
      .map((frame) => getFrameMembers(canvas, layers, frame))
      .find((objects) => objects.includes(mark))
    const isOver = members?.some(
      (o) => !drawn.includes(o) && isArranged(o) && boxContainsBox(getSceneBox(o), box)
    )
    if (isOver) mark.data = { ...mark.data, isLoose: true }
  })
}

// objects がどれも、同じフレームの並びに入っているとき、そのフレーム。
// 要素をつなぐ線は、並びには入らず、つながった相手に付いて動くため、一緒に選んでいても数えない
export const findLayoutFrame = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  objects: fabric.Object[]
): fabric.Object | undefined => {
  const ids = [...idsOf(objects.filter((o) => !isConnector(o)))]
  if (ids.length === 0) return undefined
  return canvas.getObjects().find((frame) => {
    const layout = isFrame(frame) ? frame.data?.layout : undefined
    if (!layout) return false
    const items = readItems(canvas, getFrameMembers(canvas, layers, frame))
    const itemIds = new Set(items.map(({ id }) => id))
    return ids.every((id) => itemIds.has(id))
  })
}

// 並びの中で、ids を、間隔を保ったまま1つ前（-1）か後ろ（1）へずらす。端まで来ていたら null
export const stepItems = (
  items: LayoutItem[],
  ids: ReadonlySet<string>,
  step: 1 | -1
): string[] | null => {
  const shown = items.filter(({ isHidden }) => !isHidden).map(({ id }) => id)
  // 進む先の端から順に、1つ先のものと入れ替える
  const line = step < 0 ? shown : shown.reverse()
  if (ids.has(line[0])) return null
  line.forEach((id, i) => {
    if (ids.has(id)) [line[i - 1], line[i]] = [line[i], line[i - 1]]
  })
  const next = step < 0 ? line : line.reverse()
  // 隠しているものは、同じ番目に残す
  let index = 0
  return items.map(({ id, isHidden }) => (isHidden ? id : next[index++]))
}

// フレームの並びの中で、objects を1つ前か後ろへ動かす。並べ直しは settleFrames で行う。動かせたら true
export const stepInFrame = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  frame: fabric.Object,
  objects: fabric.Object[],
  step: 1 | -1
): boolean => {
  const layout = frame.data?.layout
  const order =
    layout && stepItems(readSortedItems(canvas, layers, frame, layout), idsOf(objects), step)
  if (!order) return false
  rememberOrder(frame, order)
  return true
}

// 複製したものを、元のものの続きに並べる。ids は、元の ID から複製した ID への対応
export const placeCopiesInLayouts = (canvas: fabric.StaticCanvas, ids: Map<string, string>): void =>
  canvas.getObjects().forEach((frame) => {
    const order = frame.data?.layoutOrder
    const last = order?.findLastIndex((id) => ids.has(id)) ?? -1
    if (!order || last < 0) return
    const copies = order.flatMap((id) => ids.get(id) ?? [])
    rememberOrder(frame, [...order.slice(0, last + 1), ...copies, ...order.slice(last + 1)])
  })

// 動かしているものを、いま離したら入る所。lead は、つかんで動かしているもの。
// 並べる向きを横切る線の両端で表す
export const findDropLine = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  frame: fabric.Object,
  moving: fabric.Object[],
  lead = moving[0]
): [Point2D, Point2D] | null => {
  const layout = frame.data?.layout
  if (!layout || !isArranged(lead)) return null
  const movingIds = idsOf(moving)
  const placed = readSortedItems(canvas, layers, frame, layout).filter(
    ({ id, isHidden }) => !isHidden && !movingIds.has(id)
  )
  if (placed.length === 0) return null
  const { gap, padding } = layout
  const isRow = layout.direction === 'row'
  const { left, top, width, height } = getSceneBox(frame)
  const index = findLayoutIndex(layout, placed, getSceneBox(lead))
  const { box } = placed[Math.max(0, index - 1)]
  const at =
    index === 0
      ? (isRow ? left : top) + Math.max(0, padding - gap / 2)
      : (isRow ? box.left + box.width : box.top + box.height) + gap / 2
  return isRow
    ? [
        { x: at, y: top + padding },
        { x: at, y: top + height - padding },
      ]
    : [
        { x: left + padding, y: at },
        { x: left + width - padding, y: at },
      ]
}
