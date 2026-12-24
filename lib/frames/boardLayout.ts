import type { fabric } from 'fabric'
import { idSetOf } from '../canvas/objectLists'
import type { Layer } from '@/types'
import { isConnector } from '../connectors/connectors'
import { getSceneBox, moveInScene, unionBoxes, type SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { getOpenContents, getOutermostGroup } from '../groups/groupEditing'
import {
  arrange,
  findLayoutIndex,
  guessDirection,
  isShifted,
  sortItems,
  sortMovedItems,
  type LayoutItem,
  type MovedItems,
} from './frameLayout'
import type { FrameLayout, LayoutDirection } from './frameTypes'
import { getFrameMembers, isFrame } from './frames'
import { assignCarriers, canBeMark, createCarrierLookup, findCarrier, setCarrier } from './marks'

// ボードのフレームの中を、自動で並べる。順はフレームが覚えていて（data.layoutOrder）、
// 利用者が並べ替えたときだけ変わる

interface BoardItem extends LayoutItem {
  objects: fabric.Object[]
}

const NONE: MovedItems = { ids: new Set() }

interface Contents {
  items: BoardItem[]
  // 要素の上の書き込みと、載っている要素
  marks: { mark: fabric.Object; item: BoardItem }[]
}

// フレームの中身を、並べる単位と、それに載っている書き込みに分ける。要素をつなぐ線は、どちらにも入れない。
// 中を編集しているグループは、出してある中身をまとめて、元のグループ1つとして扱う
export const readContents = (canvas: fabric.StaticCanvas, members: fabric.Object[]): Contents => {
  const opened = new Set(getOpenContents(canvas))
  const contents = members.filter((o) => opened.has(o))
  const placed = members.filter((o) => !opened.has(o) && !isConnector(o))
  const outermost = getOutermostGroup(canvas)
  const groupId = outermost?.data?.id ?? ''
  // 書き込みだけをまとめたグループは、開いている間も、載っている要素に載せたままにする
  const markGroup = contents.length > 0 && outermost?.data?.markOf ? outermost : null
  const carrierOf = createCarrierLookup([...placed, ...contents, ...(markGroup ? [markGroup] : [])])
  const isOnOpenGroup = (o: fabric.Object) => !!groupId && o.data?.markOf === groupId
  const itemOf = new Map<fabric.Object, BoardItem>()
  const items = placed
    .filter((o) => !carrierOf(o) && !isOnOpenGroup(o))
    .map((o) => {
      const item = {
        id: o.data?.id ?? '',
        objects: [o],
        box: getSceneBox(o),
        isHidden: o.visible === false,
      }
      itemOf.set(o, item)
      return item
    })
  const groupCarrier = markGroup && carrierOf(markGroup)
  const carrierItem = groupCarrier ? itemOf.get(groupCarrier) : undefined
  const group = contents.length > 0 &&
    !carrierItem && {
      id: groupId,
      objects: contents,
      box: unionBoxes(contents.map(getSceneBox)),
      isHidden: false,
    }
  if (group) contents.forEach((o) => itemOf.set(o, group))
  const marks = placed.flatMap((mark) => {
    const carrier = carrierOf(mark)
    const item = carrier ? itemOf.get(carrier) : group && isOnOpenGroup(mark) && group
    return item ? [{ mark, item }] : []
  })
  if (carrierItem) marks.push(...contents.map((mark) => ({ mark, item: carrierItem })))
  return { items: group ? [...items, group] : items, marks }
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
    readContents(canvas, getFrameMembers(canvas, layers, frame)).items,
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

// 載っていた要素が無くなった書き込み（消した・部品にした・グループをほどいた）は、いまの位置から決め直す
const repairMarks = (canvas: fabric.StaticCanvas, members: fabric.Object[]): void => {
  if (!members.some((o) => o.data?.markOf)) return
  const { items } = readContents(canvas, members)
  const lost = items.flatMap(({ objects }) => objects.filter((o) => o.data?.markOf && canBeMark(o)))
  const opened = new Set(getOpenContents(canvas))
  assignCarriers(
    lost.filter((o) => !opened.has(o)),
    members,
    getSceneBox
  )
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
  const members = getFrameMembers(canvas, layers, frame)
  repairMarks(canvas, members)
  const { marks } = readContents(canvas, members)
  const sorted = readSortedItems(canvas, layers, frame, layout, moved)
  rememberOrder(
    frame,
    sorted.map(({ id }) => id)
  )
  const items = sorted.filter(({ isHidden }) => !isHidden)
  if (items.length === 0) return false
  const boxes = items.map(({ box }) => box)
  const { shifts, ...size } = arrange(layout, getSceneBox(frame), boxes)
  const shiftOf = new Map(items.map(({ id }, i) => [id, shifts[i]]))
  // 載っている要素を隠している間は動かさない。また出したときに、一緒に戻る
  marks.forEach(({ mark, item }) => {
    const shift = shiftOf.get(item.id)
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
  const movedItems = { ids: idSetOf(moved), leadId: lead?.data?.id }
  return canvas
    .getObjects()
    .filter((o) => isFrame(o) && !!o.data?.layout && isTarget(o))
    .map((frame) => applyFrameLayout(canvas, layers, frame, movedItems))
    .some(Boolean)
}

// 要素の置き方から、フレームの中を横と縦のどちらに並べるかを決める
export const guessLayoutDirection = (objects: fabric.Object[]): LayoutDirection => {
  const carrierOf = createCarrierLookup(objects)
  const shown = objects.filter((o) => o.visible !== false && !isConnector(o) && !carrierOf(o))
  return guessDirection(shown.map(getSceneBox))
}

// 並べる要素の上にある下線や書き込みに、載っている要素を覚えさせる。並べると、要素の間へ飛んでしまう
export const markDrawings = (members: fabric.Object[], drawings = members): void =>
  assignCarriers(drawings, members, getSceneBox)

// drawn のうち、自動で並べるフレームの要素の上に描いた線を、その要素に載せる
export const markDrawn = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  drawn: fabric.Object[]
): void => {
  const drawings = drawn.filter(canBeMark)
  if (drawings.length === 0) return
  canvas
    .getObjects()
    .filter((o) => isFrame(o) && !!o.data?.layout)
    .forEach((frame) => {
      const members = getFrameMembers(canvas, layers, frame)
      const inside = drawings.filter((o) => members.includes(o))
      if (inside.length === 0) return
      markDrawings(
        members.filter((o) => !drawn.includes(o)),
        inside
      )
    })
}

// 並べる向きで見て、重なっているか
const overlapsAlong = (direction: LayoutDirection, a: SceneBox, b: SceneBox): boolean =>
  direction === 'row'
    ? a.left < b.left + b.width && b.left < a.left + a.width
    : a.top < b.top + b.height && b.top < a.top + a.height

// 書き込みを離したとき、載る要素。同じフレームの中で動かしたものは、元の要素と並べる向きで重なっていれば、
// 載せたままにする（下線を少し下げただけで、並びに割り込ませない）。
// 要素の間に置いた区切りの線など、どれにも載らないものは、並びに入れる
const findDropCarrier = (
  mark: fabric.Object,
  others: fabric.Object[],
  direction: LayoutDirection,
  isArriving: boolean
): fabric.Object | undefined => {
  const box = getSceneBox(mark)
  const carrier = findCarrier(box, others, getSceneBox)
  if (carrier || isArriving) return carrier
  const current = createCarrierLookup([...others, mark])(mark)
  const isKept =
    current && (current.visible === false || overlapsAlong(direction, getSceneBox(current), box))
  return isKept ? current : undefined
}

// 引いて動かしたり、貼ったりした書き込みを、離した所の要素に載せ替える。arrived は、よそから来たもの
export const remarkMoved = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  moved: fabric.Object[],
  arrived: ReadonlySet<fabric.Object> = new Set()
): void => {
  const carriedBy = createCarrierLookup(moved)
  const marks = moved.filter((o) => canBeMark(o) && !carriedBy(o))
  if (marks.length === 0) return
  canvas
    .getObjects()
    .filter((o) => isFrame(o) && !!o.data?.layout)
    .forEach((frame) => {
      const { direction } = frame.data!.layout!
      const members = getFrameMembers(canvas, layers, frame)
      marks
        .filter((o) => members.includes(o) && (arrived.has(o) || !!o.data?.markOf))
        .forEach((mark) => {
          const others = members.filter((o) => !moved.includes(o))
          setCarrier(mark, findDropCarrier(mark, others, direction, arrived.has(mark)))
        })
    })
}

// objects がどれも、同じフレームの並びに入っているとき、そのフレーム。
// 要素をつなぐ線と、要素に載っている書き込みは、並びには入らず、相手に付いて動くため、一緒に選んでいても数えない
export const findLayoutFrame = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  objects: fabric.Object[]
): fabric.Object | undefined =>
  canvas.getObjects().find((frame) => {
    const layout = isFrame(frame) ? frame.data?.layout : undefined
    if (!layout) return false
    const { items, marks } = readContents(canvas, getFrameMembers(canvas, layers, frame))
    const itemIds = new Set(items.map(({ id }) => id))
    const marked = new Set(marks.map(({ mark }) => mark))
    const arranged = objects.filter((o) => !isConnector(o) && !marked.has(o))
    return arranged.length > 0 && arranged.every((o) => itemIds.has(o.data?.id ?? ''))
  })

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
    layout && stepItems(readSortedItems(canvas, layers, frame, layout), idSetOf(objects), step)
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
  if (!layout || isConnector(lead)) return null
  const members = getFrameMembers(canvas, layers, frame)
  // 書き込みは、要素の上で離すと、その要素に載る
  const isArriving = !members.includes(lead)
  const others = members.filter((o) => !moving.includes(o))
  const canMark = canBeMark(lead) && (isArriving || !!lead.data?.markOf)
  if (canMark && findDropCarrier(lead, others, layout.direction, isArriving)) return null
  const movingIds = idSetOf(moving)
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
