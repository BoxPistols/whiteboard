import { boxCenter, boxContainsPoint, type SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import type { FrameLayout, LayoutDirection } from './frameTypes'

// 自動で並べる計算。キャンバスにもレイヤーにも頼らないため、ボードのフレームにも、部品の中のフレームにも使える

const EPSILON = 0.01

// 計算の誤差ではなく、動かす必要があるずれか
export const isShifted = ({ x, y }: Point2D): boolean =>
  Math.abs(x) > EPSILON || Math.abs(y) > EPSILON

export interface Arrangement {
  // 要素ごとの、いまの位置からのずれ
  shifts: Point2D[]
  // 並べた中身が収まる枠の大きさ（線の太さも含む）
  width: number
  height: number
}

// 並べるもの1つ分
export interface LayoutItem {
  id: string
  box: SceneBox
  // 隠しているものは並べないが、また出したときに同じ所へ戻るよう、順だけは持つ
  isHidden: boolean
}

// 並べる向きに見た中心の位置
const centerAlong = ({ direction }: FrameLayout, { left, top, width, height }: SceneBox): number =>
  direction === 'row' ? left + width / 2 : top + height / 2

// 並んでいるものの中で、box が入る順番
export const findLayoutIndex = (
  layout: FrameLayout,
  placed: LayoutItem[],
  box: SceneBox
): number => {
  const center = centerAlong(layout, box)
  const next = placed.findIndex((item) => !item.isHidden && centerAlong(layout, item.box) > center)
  return next < 0 ? placed.length : next
}

// 並べる順。覚えている順（ID）を保ち、そこに無いものは、いまの位置で間に入れる。
// 毎回位置で決め直すと、大きくなった要素の中心が隣を越えたときに、順が入れ替わってしまう
export const sortItems = <T extends LayoutItem>(
  layout: FrameLayout,
  items: T[],
  order: string[] = []
): T[] => {
  const byId = new Map(items.map((item) => [item.id, item]))
  const known = new Set(order)
  const sorted = order.flatMap((id) => byId.get(id) ?? [])
  items
    .filter((item) => !known.has(item.id))
    .forEach((item) => sorted.splice(findLayoutIndex(layout, sorted, item.box), 0, item))
  return sorted
}

// 引いて動かしたもの
export interface MovedItems {
  ids: ReadonlySet<string>
  // つかんで動かしたもの。いくつも一緒に動かしたときは、どれも、これが入る所に続けて入れる
  leadId?: string
}

// 並べる順。動かしたものは、覚えている順によらず、いまの位置で入れ直す
export const sortMovedItems = <T extends LayoutItem>(
  layout: FrameLayout,
  items: T[],
  order: string[] = [],
  { ids, leadId }: MovedItems
): T[] => {
  const lead = items.find(({ id }) => id === leadId)
  if (!lead) {
    const known = order.filter((id) => !ids.has(id))
    return sortItems(layout, items, known)
  }
  const pick = (isMoved: boolean) => items.filter(({ id }) => ids.has(id) === isMoved)
  const rest = sortItems(layout, pick(false), order)
  const index = findLayoutIndex(layout, rest, lead.box)
  return [...rest.slice(0, index), ...sortItems(layout, pick(true), order), ...rest.slice(index)]
}

const isSeparated = (starts: [number, number][]): boolean =>
  [...starts]
    .sort(([a], [b]) => a - b)
    .every(([start], i, sorted) => i === 0 || start >= sorted[i - 1][1] - EPSILON)

const rangeOf = (values: number[]): number => Math.max(...values) - Math.min(...values)

// いまの置き方から、横と縦のどちらに並べるかを決める。中心の散らばりだけで決めると、
// 左をそろえて縦に並べた、長さの違う文を、横に並べてしまう
export const guessDirection = (boxes: SceneBox[]): LayoutDirection => {
  if (boxes.length < 2) return 'row'
  const isRow = isSeparated(boxes.map(({ left, width }) => [left, left + width]))
  const isColumn = isSeparated(boxes.map(({ top, height }) => [top, top + height]))
  if (isRow !== isColumn) return isRow ? 'row' : 'column'
  const centers = boxes.map(boxCenter)
  return rangeOf(centers.map(({ y }) => y)) > rangeOf(centers.map(({ x }) => x)) ? 'column' : 'row'
}

// 並べた要素の上に描いた線は、載っている要素と一緒にずらす。boxes と shifts は、並べた要素の、前の位置とずれ。
// 要素を大きくした直後は隣と重なっているため、中心がいちばん近いものを、載っている要素とみなす
export const shiftUnder = (
  mark: SceneBox,
  boxes: SceneBox[],
  shifts: Point2D[]
): Point2D | undefined => {
  const center = boxCenter(mark)
  const distanceTo = (box: SceneBox): number => {
    const { x, y } = boxCenter(box)
    return Math.hypot(x - center.x, y - center.y)
  }
  return boxes
    .map((box, i) => ({ box, shift: shifts[i] }))
    .filter(({ box }) => boxContainsPoint(box, center))
    .sort((a, b) => distanceTo(a.box) - distanceTo(b.box))[0]?.shift
}

// 並べる順に渡した要素を、枠の左上から並べる。中身が1つも無いときの大きさは決められない
export const arrange = (
  { direction, gap, padding, align }: FrameLayout,
  origin: { left: number; top: number },
  boxes: SceneBox[]
): Arrangement => {
  const isRow = direction === 'row'
  const lengthOf = (box: SceneBox) => (isRow ? box.width : box.height)
  const breadthOf = (box: SceneBox) => (isRow ? box.height : box.width)
  const breadth = Math.max(...boxes.map(breadthOf))
  let cursor = padding
  const shifts = boxes.map((box) => {
    const slack = breadth - breadthOf(box)
    const across = padding + { start: 0, center: slack / 2, end: slack }[align]
    const [x, y] = isRow ? [cursor, across] : [across, cursor]
    cursor += lengthOf(box) + gap
    return { x: origin.left + x - box.left, y: origin.top + y - box.top }
  })
  const total = cursor - gap + padding
  const thickness = breadth + padding * 2
  return {
    shifts,
    width: isRow ? total : thickness,
    height: isRow ? thickness : total,
  }
}
