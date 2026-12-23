import type { SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import type { FrameLayout } from './frameTypes'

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
