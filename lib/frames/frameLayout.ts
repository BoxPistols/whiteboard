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

// 並べる順。並べる向きに見て、いま前にあるものから並べる
export const sortAlong = <T>(
  { direction }: FrameLayout,
  items: T[],
  boxOf: (item: T) => SceneBox
): T[] => {
  const along = (item: T): number => {
    const { left, top, width, height } = boxOf(item)
    return direction === 'row' ? left + width / 2 : top + height / 2
  }
  return [...items].sort((a, b) => along(a) - along(b))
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
