import type { fabric } from 'fabric'
import { getVisibleBox } from '../canvas/viewport'
import { boxContainsPoint } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'

const positions = new WeakMap<fabric.Canvas, Point2D>()

export const recordPointer = (canvas: fabric.Canvas, point: Point2D | null): void => {
  if (point) positions.set(canvas, point)
  else positions.delete(canvas)
}

// 貼り付け先に使う、最後にポインターがあった位置（ボードの座標）。画面の外にあれば null
export const getLastPointer = (canvas: fabric.Canvas): Point2D | null => {
  const point = positions.get(canvas)
  return point && boxContainsPoint(getVisibleBox(canvas), point) ? point : null
}
