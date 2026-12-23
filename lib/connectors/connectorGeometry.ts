import { fabric } from 'fabric'
import { nearestOnSegment, type Point2D } from '../geometry/linear'
import type { AnchorSide } from './connectorTypes'

export const ANCHOR_SIDES: AnchorSide[] = ['top', 'right', 'bottom', 'left']

type OutlineKind = 'rect' | 'ellipse' | 'polygon'

// 接続先の輪郭。中心・傾き・半径（幅と高さの半分）と、多角形なら頂点で表す
export interface Outline {
  kind: OutlineKind
  center: Point2D
  angle: number
  halfWidth: number
  halfHeight: number
  // 半径を 1 とした、中心からの頂点位置
  vertices: Point2D[]
  sides: Record<AnchorSide, Point2D>
}

const RECT_VERTICES: Point2D[] = [
  { x: -1, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
]
const DIAMOND_VERTICES: Point2D[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
]
const TRIANGLE_VERTICES: Point2D[] = [
  { x: 0, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
]
const SIDES: Record<AnchorSide, Point2D> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
}
const TRIANGLE_SIDES: Record<AnchorSide, Point2D> = {
  ...SIDES,
  right: { x: 0.5, y: 0 },
  left: { x: -0.5, y: 0 },
}
const NORMALS = SIDES

const rotate = (p: Point2D, degrees: number): Point2D => {
  const rad = (degrees * Math.PI) / 180
  return {
    x: p.x * Math.cos(rad) - p.y * Math.sin(rad),
    y: p.x * Math.sin(rad) + p.y * Math.cos(rad),
  }
}

export const getOutline = (obj: fabric.Object): Outline => {
  const { angle, scaleX, scaleY, translateX, translateY } = fabric.util.qrDecompose(
    obj.calcTransformMatrix() as number[]
  ) as { angle: number; scaleX: number; scaleY: number; translateX: number; translateY: number }
  // 自身の拡大率は線幅に掛からない（resize.ts が strokeUniform を使う）ため、親の分だけ掛ける
  const parentScale = Math.abs(scaleX / (obj.scaleX || 1))
  const stroke = (obj.strokeWidth ?? 0) * parentScale
  const isRound = obj.type === 'ellipse' || obj.type === 'circle'
  const isTriangle = obj.data?.type === 'triangle'
  const isDiamond = obj.data?.type === 'diamond'
  return {
    kind: isRound ? 'ellipse' : isTriangle || isDiamond ? 'polygon' : 'rect',
    center: { x: translateX, y: translateY },
    angle,
    halfWidth: Math.max(1, ((obj.width ?? 0) * Math.abs(scaleX) + stroke) / 2),
    halfHeight: Math.max(1, ((obj.height ?? 0) * Math.abs(scaleY) + stroke) / 2),
    vertices: isTriangle ? TRIANGLE_VERTICES : isDiamond ? DIAMOND_VERTICES : RECT_VERTICES,
    sides: isTriangle ? TRIANGLE_SIDES : SIDES,
  }
}

type Placement = Pick<Outline, 'center' | 'angle'>
type Extent = Placement & Pick<Outline, 'halfWidth' | 'halfHeight'>

// 中心からの傾きに沿った位置と、ボードの座標を変換する
export const fromOutlineSpace = (o: Placement, local: Point2D): Point2D => {
  const r = rotate(local, o.angle)
  return { x: o.center.x + r.x, y: o.center.y + r.y }
}

export const toOutlineSpace = (o: Placement, p: Point2D): Point2D =>
  rotate({ x: p.x - o.center.x, y: p.y - o.center.y }, -o.angle)

// 中心を 0、縁を ±1 とした位置と、ボードの座標を変換する
export const fromRelative = (o: Extent, at: Point2D): Point2D =>
  fromOutlineSpace(o, { x: at.x * o.halfWidth, y: at.y * o.halfHeight })

export const toRelative = (o: Extent, p: Point2D): Point2D => {
  const { x, y } = toOutlineSpace(o, p)
  return { x: x / o.halfWidth, y: y / o.halfHeight }
}

// 四辺の接続点。gap だけ外側へ離す
export const getSidePoint = (o: Outline, side: AnchorSide, gap = 0): Point2D =>
  fromOutlineSpace(o, {
    x: o.sides[side].x * o.halfWidth + NORMALS[side].x * gap,
    y: o.sides[side].y * o.halfHeight + NORMALS[side].y * gap,
  })

// 中心から dir へ伸ばした半直線が、輪郭と交わるまでの距離
const distanceToEdge = (o: Outline, dir: Point2D): number => {
  if (o.kind === 'ellipse') {
    return 1 / Math.hypot(dir.x / o.halfWidth, dir.y / o.halfHeight)
  }
  const points = o.vertices.map((v) => ({ x: v.x * o.halfWidth, y: v.y * o.halfHeight }))
  let best = 0
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]
    const ex = b.x - a.x
    const ey = b.y - a.y
    const det = dir.x * ey - dir.y * ex
    if (Math.abs(det) < 1e-9) return
    const t = (a.x * ey - a.y * ex) / det
    const u = (a.x * dir.y - a.y * dir.x) / det
    if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.max(best, t)
  })
  return best
}

// 中心から target へ向かう線が輪郭を出る点。gap だけ外側へ離す
export const clipToOutline = (o: Outline, target: Point2D, gap = 0): Point2D => {
  const local = toOutlineSpace(o, target)
  const length = Math.hypot(local.x, local.y)
  if (length < 1e-6) return { ...o.center }
  const dir = { x: local.x / length, y: local.y / length }
  const distance = distanceToEdge(o, dir) + gap
  return fromOutlineSpace(o, { x: dir.x * distance, y: dir.y * distance })
}

export const isInsideOutline = (o: Outline, p: Point2D, margin = 0): boolean => {
  const local = toOutlineSpace(o, p)
  const length = Math.hypot(local.x, local.y)
  if (length < 1e-6) return true
  return length <= distanceToEdge(o, { x: local.x / length, y: local.y / length }) + margin
}

// 強調表示に使う輪郭の頂点列（円は多角形で近似する）
const ELLIPSE_SEGMENTS = 40
export const getOutlinePoints = (o: Outline): Point2D[] => {
  const unit =
    o.kind === 'ellipse'
      ? Array.from({ length: ELLIPSE_SEGMENTS }, (_, i) => {
          const t = (i / ELLIPSE_SEGMENTS) * Math.PI * 2
          return { x: Math.cos(t), y: Math.sin(t) }
        })
      : o.vertices
  return unit.map((v) => fromOutlineSpace(o, { x: v.x * o.halfWidth, y: v.y * o.halfHeight }))
}

// 輪郭の上の、p にいちばん近い点
export const nearestOnOutline = (o: Outline, p: Point2D): Point2D => {
  const points = getOutlinePoints(o)
  const [nearest] = points
    .map((point, i) => nearestOnSegment(p, point, points[(i + 1) % points.length]))
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))
  // 円は多角形で近似しているため、最後に本当の輪郭へ合わせる
  return clipToOutline(o, nearest)
}
