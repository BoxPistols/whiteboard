import type { fabric } from 'fabric'
import { isEdgePanning } from '../canvas/edgePan'
import { isMetaOrCtrlHeld } from '../dom/platform'
import type { SceneBox } from '../geometry/absolute'
import { snapToAngle, type Point2D } from '../geometry/linear'
import { SNAP_THRESHOLD_PX, snapEdges, type SnapGuide } from '../snapping'
import { useCanvasStore } from '../store'
import { toDrawPoint } from './drawing'
import { createSnapTargets } from './snapTargets'

export interface PointSnap {
  point: Point2D
  hasX: boolean
  hasY: boolean
  // 描いている範囲 box から、そろった相手まで伸ばした案内の線
  guidesFor: (box: SceneBox) => SnapGuide[]
}

export interface PointAxes {
  x: boolean
  y: boolean
}

// Shift を押している間、線の角度をこの刻みにする
const LINE_ANGLE_STEP = 45
const SAME_LINE = 0.01
const BOTH: PointAxes = { x: true, y: true }

export const isGridSnapOn = (): boolean => {
  const { gridSnapEnabled, gridSize } = useCanvasStore.getState()
  return gridSnapEnabled && gridSize > 0
}

// ⌘/Ctrl を押している間と、画面を送っている間は、ほかの要素に吸い付かない
export const canSnapToObjects = (canvas: fabric.Canvas, e: Event): boolean =>
  !isMetaOrCtrlHeld(e) && !isEdgePanning(canvas)

const NO_SNAP = { hasX: false, hasY: false, guidesFor: () => [] }

export type PointSnapper = (e: Event, point: Point2D, axes?: PointAxes) => PointSnap

// 描くときの点や線の端を、ほかの要素の辺・中央にそろえる関数を作る。
// グリッドへの吸着がオンのときは、線の交点に合わせ、ほかの要素にはそろえない
export const createPointSnapper = (
  canvas: fabric.Canvas,
  skip: fabric.Object[] = []
): PointSnapper => {
  const getBoxes = createSnapTargets(canvas, skip)
  return (e, point, axes = BOTH) => {
    const isFree = isGridSnapOn() || !canSnapToObjects(canvas, e)
    const { dx, dy, hasX, hasY, guidesFor } = snapEdges(
      axes.x ? [point.x] : [],
      axes.y ? [point.y] : [],
      isFree ? [] : getBoxes(),
      SNAP_THRESHOLD_PX / canvas.getZoom()
    )
    const { x, y } = toDrawPoint(point)
    return { point: { x: x + dx, y: y + dy }, hasX, hasY, guidesFor }
  }
}

// 描き始めから離れている向き。近いうちにそろえると、描き始めと同じ位置へ吸い付いてつぶれる
export const awayFrom = (canvas: fabric.Canvas, start: Point2D, point: Point2D): PointAxes => {
  const threshold = SNAP_THRESHOLD_PX / canvas.getZoom()
  return {
    x: Math.abs(point.x - start.x) > threshold,
    y: Math.abs(point.y - start.y) > threshold,
  }
}

// 線の端を置く位置。グリッドと、Shift を押している間の角度の刻みに合わせる
export const getLineEnd = (e: MouseEvent, fixed: Point2D, pointer: Point2D): Point2D => {
  const point = toDrawPoint(pointer)
  return e.shiftKey ? snapToAngle(fixed, point, LINE_ANGLE_STEP) : point
}

interface LineEndOptions {
  e: MouseEvent
  // 反対の端
  fixed: Point2D
  end: Point2D
  // 1つの要素の中に引いている線か。中の下線や区切り線は、まわりの要素にはそろえない
  isWithin: boolean
}

// 線の、どこにもつながっていない端をそろえる。ほとんど横か縦の線は、ほかの要素より先に、まっすぐにする。
// 角度を固定しているときは、向きを変えずに長さだけを合わせる
export const snapLineEnd = (
  canvas: fabric.Canvas,
  snap: PointSnapper,
  { e, fixed, end, isWithin }: LineEndOptions
): PointSnap => {
  const away = awayFrom(canvas, fixed, end)
  const isNear = !away.x && !away.y
  if (isGridSnapOn() || isNear || !canSnapToObjects(canvas, e)) return { ...NO_SNAP, point: end }
  if (!e.shiftKey) {
    const straight = { x: away.x ? end.x : fixed.x, y: away.y ? end.y : fixed.y }
    return isWithin ? { ...NO_SNAP, point: straight } : snap(e, straight, away)
  }
  if (isWithin) return { ...NO_SNAP, point: end }
  const isLevel = Math.abs(end.y - fixed.y) < SAME_LINE
  const isUpright = Math.abs(end.x - fixed.x) < SAME_LINE
  return snap(e, end, { x: isLevel, y: isUpright })
}

// 正方形に描くとき、反対の角にあたる点
export const squareCorner = (start: Point2D, { x, y }: Point2D): Point2D => {
  const size = Math.max(Math.abs(x - start.x), Math.abs(y - start.y))
  return { x: start.x + (x >= start.x ? size : -size), y: start.y + (y >= start.y ? size : -size) }
}

// 正方形の角を、近い方の1つの向きだけでそろえる（両方をそろえると正方形でなくなる）
export const snapSquare = (start: Point2D, corner: Point2D, snap: PointSnap): Point2D => {
  const { point, hasX, hasY } = snap
  if (!hasX && !hasY) return point
  const isByX = hasX && (!hasY || Math.abs(point.x - corner.x) <= Math.abs(point.y - corner.y))
  const size = isByX ? Math.abs(point.x - start.x) : Math.abs(point.y - start.y)
  return {
    x: start.x + Math.sign(corner.x - start.x || 1) * size,
    y: start.y + Math.sign(corner.y - start.y || 1) * size,
  }
}
