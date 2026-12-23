import { fabric } from 'fabric'
import { createArrowPathData } from '../canvasUtils'

export interface Point2D {
  x: number
  y: number
}

const MIN_LINEAR_LENGTH = 1
// 矢印パスの先頭からのコマンド列（createArrowPathData が生成する形）
const ARROW_COMMANDS = 'MLMLLZ'

type PathCommand = [string, ...number[]]

// fabric の型定義に無い内部 API を型付きで扱うためのビュー
interface PathInternals {
  path: PathCommand[]
  _setPath: (path: string, options: { left: number; top: number }) => void
}

const pathOf = (obj: fabric.Object) => obj as unknown as PathInternals

// data.type が欠けた旧データ（旧グループ解除/ペーストで消えていた）も、パス形状から矢印と判定する
export const isArrowObject = (obj: fabric.Object): boolean => {
  if (obj.type !== 'path') return false
  if (obj.data?.type === 'arrow') return true
  const commands = pathOf(obj).path
  if (commands?.length !== ARROW_COMMANDS.length) return false
  return commands.map((c) => c[0]).join('') === ARROW_COMMANDS && commands[0][1] === -commands[3][1]
}

export const isLinearObject = (obj: fabric.Object): boolean =>
  obj.type === 'line' || isArrowObject(obj)

const rotate = (p: Point2D, degrees: number): Point2D => {
  const rad = (degrees * Math.PI) / 180
  return {
    x: p.x * Math.cos(rad) - p.y * Math.sin(rad),
    y: p.x * Math.sin(rad) + p.y * Math.cos(rad),
  }
}

// 始点・終点を、オブジェクトの left/top と同じ座標系で返す
export const getLinearEndpoints = (obj: fabric.Object): [Point2D, Point2D] => {
  const center = obj.getCenterPoint()
  let start: Point2D
  let end: Point2D
  if (obj.type === 'line') {
    const { x1 = 0, y1 = 0, x2 = 0, y2 = 0 } = obj as fabric.Line
    const cx = (x1 + x2) / 2
    const cy = (y1 + y2) / 2
    start = { x: x1 - cx, y: y1 - cy }
    end = { x: x2 - cx, y: y2 - cy }
  } else {
    // 先頭の点は矢じりの付け根のことがあるため、いちばん外側の点を端とみなす
    const half = Math.max(...pathOf(obj).path.map((c) => Math.abs(c[1] ?? 0)))
    start = { x: -half, y: 0 }
    end = { x: half, y: 0 }
  }
  const toParent = (p: Point2D): Point2D => {
    const scaled = {
      x: p.x * (obj.scaleX ?? 1) * (obj.flipX ? -1 : 1),
      y: p.y * (obj.scaleY ?? 1) * (obj.flipY ? -1 : 1),
    }
    const r = rotate(scaled, obj.angle ?? 0)
    return { x: center.x + r.x, y: center.y + r.y }
  }
  return [toParent(start), toParent(end)]
}

// 始点・終点から線/矢印を組み直す。拡大率ではなく形状を更新するので線幅と矢じりは変形しない
export const setLinearEndpoints = (obj: fabric.Object, start: Point2D, end: Point2D): void => {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const center = new fabric.Point((start.x + end.x) / 2, (start.y + end.y) / 2)
  obj.set({ scaleX: 1, scaleY: 1, flipX: false, flipY: false, skewX: 0, skewY: 0 })
  if (obj.type === 'line') {
    ;(obj as fabric.Line).set({ x1: start.x, y1: start.y, x2: end.x, y2: end.y, angle: 0 })
  } else {
    const length = Math.max(MIN_LINEAR_LENGTH, Math.hypot(dx, dy))
    const { headScale = 1, heads } = obj.data ?? {}
    pathOf(obj)._setPath(createArrowPathData(length, headScale, heads), { left: 0, top: 0 })
    obj.set({ angle: (Math.atan2(dy, dx) * 180) / Math.PI })
  }
  obj.setPositionByOrigin(center, 'center', 'center')
  obj.dirty = true
  obj.setCoords()
}

// fixed から見た向きを、決まった角度の刻みにそろえる（Shift を押しながら線を引くとき）
export const snapToAngle = (fixed: Point2D, point: Point2D, degrees: number): Point2D => {
  const step = (degrees * Math.PI) / 180
  const angle = Math.round(Math.atan2(point.y - fixed.y, point.x - fixed.x) / step) * step
  const length = Math.hypot(point.x - fixed.x, point.y - fixed.y)
  return { x: fixed.x + Math.cos(angle) * length, y: fixed.y + Math.sin(angle) * length }
}

export const nearestOnSegment = (p: Point2D, a: Point2D, b: Point2D): Point2D => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared
  const clamped = Math.max(0, Math.min(1, t))
  return { x: a.x + dx * clamped, y: a.y + dy * clamped }
}

export const distanceToSegment = (p: Point2D, a: Point2D, b: Point2D): number => {
  const nearest = nearestOnSegment(p, a, b)
  return Math.hypot(p.x - nearest.x, p.y - nearest.y)
}

export const getLinearLength = (obj: fabric.Object): number => {
  const [a, b] = getLinearEndpoints(obj)
  return Math.hypot(b.x - a.x, b.y - a.y)
}

// 始点を固定して長さだけ変える
export const setLinearLength = (obj: fabric.Object, length: number): void => {
  const [a, b] = getLinearEndpoints(obj)
  const current = Math.hypot(b.x - a.x, b.y - a.y)
  const dir = current > 0 ? { x: (b.x - a.x) / current, y: (b.y - a.y) / current } : { x: 1, y: 0 }
  setLinearEndpoints(obj, a, { x: a.x + dir.x * length, y: a.y + dir.y * length })
}
