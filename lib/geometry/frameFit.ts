import type { FrameLayout } from '../frames/frameTypes'
import type { Point2D } from './linear'

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

// 部品の中で、中身を自動で並べているフレームの伸び縮み。枠だけを変え、中身の大きさは保つ

const lackOf = (starts: number[], ends: number[], length: number): number =>
  Math.max(0, Math.max(...ends) - Math.min(...starts) - length) / 2

// 変形した後の枠。中身がはみ出すところまでは縮めない
export const fitFrameBox = (frame: Box, members: Box[], sx: number, sy: number): Box => {
  const left = frame.left * sx
  const right = frame.right * sx
  const top = frame.top * sy
  const bottom = frame.bottom * sy
  const x = lackOf(
    members.map((b) => b.left),
    members.map((b) => b.right),
    right - left
  )
  const y = lackOf(
    members.map((b) => b.top),
    members.map((b) => b.bottom),
    bottom - top
  )
  return { left: left - x, right: right + x, top: top - y, bottom: bottom + y }
}

const shiftOf = (
  align: FrameLayout['align'],
  [start, end]: [number, number],
  [nextStart, nextEnd]: [number, number]
): number =>
  ({
    start: nextStart - start,
    center: (nextStart + nextEnd - start - end) / 2,
    end: nextEnd - end,
  })[align]

// 枠が before から after に変わったとき、中身を動かす量。
// 並べる向きはまとまりごと真ん中に、もう一方の向きは揃え方のとおりに置く
export const shiftInFrame = (
  { direction, align }: FrameLayout,
  before: Box,
  after: Box
): Point2D => {
  const isRow = direction === 'row'
  return {
    x: shiftOf(isRow ? 'center' : align, [before.left, before.right], [after.left, after.right]),
    y: shiftOf(isRow ? align : 'center', [before.top, before.bottom], [after.top, after.bottom]),
  }
}
