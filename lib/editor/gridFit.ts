import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { isConnector } from '../connectors/connectors'
import { findLayoutFrame } from '../frames/boardLayout'
import { boxOfPoints } from '../geometry/absolute'
import { getLinearPoints, isLinearObject, type Point2D } from '../geometry/linear'
import { getParentPlaneBox } from '../geometry/resize'

// 計算の誤差だけのずれは、そろっているとみなす
const TOLERANCE = 1e-6

// グリッドにそろえられる要素か。つながった線は相手に、自動で並べた要素は並びに、位置が決まる
export const canFitToGrid = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  obj: fabric.Object
): boolean =>
  obj.selectable !== false && !isConnector(obj) && !findLayoutFrame(canvas, layers, [obj])

const shiftOf = (pos: number, gridSize: number): number => {
  const shift = Math.round(pos / gridSize) * gridSize - pos
  return Math.abs(shift) < TOLERANCE ? 0 : shift
}

// 左上の角を、いちばん近い線の交点に合わせるための移動量。
// 線は、描くときに端が交点に合うため、太さを含めずに測る
export const getGridShift = (obj: fabric.Object, gridSize: number): Point2D => {
  const { left, top } = isLinearObject(obj)
    ? boxOfPoints(getLinearPoints(obj))
    : getParentPlaneBox(obj)
  return { x: shiftOf(left, gridSize), y: shiftOf(top, gridSize) }
}
