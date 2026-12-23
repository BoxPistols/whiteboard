import { fabric } from 'fabric'
import { createArrowPathData } from '../canvasUtils'
import { routeFree, type Direction } from '../connectors/elbowRoute'
import type { SceneBox } from './absolute'
import { createElbowPathData } from './elbowPath'

export interface Point2D {
  x: number
  y: number
}

// 両端から、線が出ていく向き
interface ElbowDirections {
  start?: Direction
  end?: Direction
}

// かぎ形の線の道筋。points は、曲がる所を順に並べたもの（始点からの位置で、パスと同じ座標）
export interface ElbowLine extends ElbowDirections {
  points: Point2D[]
}

const MIN_LINEAR_LENGTH = 1
// 矢印パスの先頭からのコマンド列（createArrowPathData が生成する形）
const ARROW_COMMANDS = 'MLMLLZ'

type PathCommand = [string, ...number[]]

// fabric の型定義に無い内部 API を型付きで扱うためのビュー
interface PathInternals {
  path: PathCommand[]
  pathOffset: Point2D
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

// 原点を中心に回す
export const rotate = (p: Point2D, degrees: number): Point2D => {
  const rad = (degrees * Math.PI) / 180
  return {
    x: p.x * Math.cos(rad) - p.y * Math.sin(rad),
    y: p.x * Math.sin(rad) + p.y * Math.cos(rad),
  }
}

// 線の形。elbow は、縦と横だけで折れるかぎ形
export type LineShape = 'straight' | 'elbow'

export const isElbow = (obj: fabric.Object): boolean => !!obj.data?.elbow?.points

// 始点から終点までの、線の通り道（まっすぐな線では両端だけ）を、
// オブジェクトの left/top と同じ座標系で返す
export const getLinearPoints = (obj: fabric.Object): Point2D[] => {
  const points = obj.data?.elbow?.points
  if (!points) return getLinearEndpoints(obj)
  const center = obj.getCenterPoint()
  const { pathOffset } = pathOf(obj)
  return points.map(({ x, y }) => {
    const local = {
      x: (x - pathOffset.x) * (obj.scaleX ?? 1) * (obj.flipX ? -1 : 1),
      y: (y - pathOffset.y) * (obj.scaleY ?? 1) * (obj.flipY ? -1 : 1),
    }
    const r = rotate(local, obj.angle ?? 0)
    return { x: center.x + r.x, y: center.y + r.y }
  })
}

// 始点・終点を、オブジェクトの left/top と同じ座標系で返す
export const getLinearEndpoints = (obj: fabric.Object): [Point2D, Point2D] => {
  if (isElbow(obj)) {
    const points = getLinearPoints(obj)
    return [points[0], points[points.length - 1]]
  }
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

const RESET_TRANSFORM = { scaleX: 1, scaleY: 1, flipX: false, flipY: false, skewX: 0, skewY: 0 }

// 線を、通り道の点から組み直す。まっすぐな線では、両端だけを使う。
// かぎ形の線は、自身の傾きを保つ（傾いたグループを開いても、道筋が変わらないように）
export const setLinearPoints = (
  obj: fabric.Object,
  points: Point2D[],
  directions?: ElbowDirections
): void => {
  const [start] = points
  if (!isElbow(obj)) {
    setLinearEndpoints(obj, start, points[points.length - 1])
    return
  }
  const { headScale = 1, heads, elbow } = obj.data ?? {}
  const angle = obj.angle ?? 0
  const local = points.map((p) => rotate({ x: p.x - start.x, y: p.y - start.y }, -angle))
  const { start: startDirection, end: endDirection } = directions ?? elbow ?? {}
  obj.data = {
    ...obj.data,
    elbow: {
      points: local,
      ...(startDirection && endDirection && { start: startDirection, end: endDirection }),
    },
  }
  obj.set(RESET_TRANSFORM)
  pathOf(obj)._setPath(createElbowPathData(local, headScale, heads), { left: 0, top: 0 })
  const offset = rotate(pathOf(obj).pathOffset, angle)
  obj.setPositionByOrigin(
    new fabric.Point(start.x + offset.x, start.y + offset.y),
    'center',
    'center'
  )
  obj.dirty = true
  obj.setCoords()
}

// 始点・終点から線/矢印を組み直す。拡大率ではなく形状を更新するので線幅と矢じりは変形しない。
// かぎ形の線では、others をなるべく横切らない道筋を選び直す
export const setLinearEndpoints = (
  obj: fabric.Object,
  start: Point2D,
  end: Point2D,
  others?: SceneBox[]
): void => {
  if (isElbow(obj)) {
    const angle = obj.angle ?? 0
    const [from, to] = [start, end].map((p) => rotate(p, -angle))
    // 端の向きは、つながった図形に合わせて決め直す
    obj.data = { ...obj.data, elbow: { points: [] } }
    setLinearPoints(
      obj,
      routeFree(from, to, angle === 0 ? others : []).map((p) => rotate(p, angle))
    )
    return
  }
  const dx = end.x - start.x
  const dy = end.y - start.y
  const center = new fabric.Point((start.x + end.x) / 2, (start.y + end.y) / 2)
  obj.set(RESET_TRANSFORM)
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

// 線の形を変える。両端の位置は変えない
export const setLineShape = (obj: fabric.Object, shape: LineShape, others?: SceneBox[]): void => {
  if (!isArrowObject(obj) || isElbow(obj) === (shape === 'elbow')) return
  const [start, end] = getLinearEndpoints(obj)
  const { elbow: _elbow, ...data } = obj.data ?? {}
  // 古いデータの矢印はパスの形で見分けているため、形が変わっても矢印と分かるようにする
  obj.data = { ...data, type: 'arrow', ...(shape === 'elbow' && { elbow: { points: [] } }) }
  if (shape === 'elbow') obj.set({ angle: 0 })
  setLinearEndpoints(obj, start, end, others)
}
