import { ARROW_HEAD_LENGTH, ARROW_HEAD_WIDTH, type LineHeads } from '../canvasUtils'
import type { Point2D } from './linear'

// かぎ形の線の、角の丸み
const CORNER_RADIUS = 8
const CORNER_STEPS = 6

const distance = (a: Point2D, b: Point2D): number => Math.hypot(b.x - a.x, b.y - a.y)

// a から b へ length だけ進んだ点
const toward = (a: Point2D, b: Point2D, length: number): Point2D => {
  const total = distance(a, b) || 1
  return { x: a.x + ((b.x - a.x) * length) / total, y: a.y + ((b.y - a.y) * length) / total }
}

// 角を、短い直線をつないだ曲線に置き換える
const roundCorner = (before: Point2D, corner: Point2D, after: Point2D, radius: number) => {
  const reach = Math.min(radius, distance(before, corner) / 2, distance(corner, after) / 2)
  const from = toward(corner, before, reach)
  const to = toward(corner, after, reach)
  return Array.from({ length: CORNER_STEPS + 1 }, (_, i) => {
    const t = i / CORNER_STEPS
    const [p, q] = [
      { x: from.x + (corner.x - from.x) * t, y: from.y + (corner.y - from.y) * t },
      { x: corner.x + (to.x - corner.x) * t, y: corner.y + (to.y - corner.y) * t },
    ]
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
  })
}

// 曲がる所に丸みを付けた点の並び
export const roundCorners = (points: Point2D[], scale = 1): Point2D[] =>
  points.flatMap((p, i) =>
    i === 0 || i === points.length - 1
      ? [p]
      : roundCorner(points[i - 1], p, points[i + 1], CORNER_RADIUS * scale)
  )

const PRECISION = 1000
const format = ({ x, y }: Point2D): string =>
  `${Math.round(x * PRECISION) / PRECISION} ${Math.round(y * PRECISION) / PRECISION}`

// 先端が tip で、before の側から来る矢じり
const headPath = (before: Point2D, tip: Point2D, scale: number): string => {
  const length = Math.min(ARROW_HEAD_LENGTH * scale, distance(before, tip))
  const half = (ARROW_HEAD_WIDTH * length) / ARROW_HEAD_LENGTH / 2
  const base = toward(tip, before, length)
  const unit = toward({ x: 0, y: 0 }, { x: tip.x - before.x, y: tip.y - before.y }, 1)
  const wings = [-1, 1].map((sign) => ({
    x: base.x - unit.y * half * sign,
    y: base.y + unit.x * half * sign,
  }))
  return `M ${format(wings[0])} L ${format(tip)} L ${format(wings[1])} Z`
}

// かぎ形の線のパス。points は、曲がる所を順に並べたもの。
// 線は直線ごとに切り離して描く（続けて描くと、矢じりの塗りの色が、線で囲まれた所まで塗ってしまう）
export const createElbowPathData = (
  points: Point2D[],
  headScale = 1,
  heads: LineHeads = 'end'
): string => {
  const last = points.length - 1
  const headOf = (tip: Point2D, before: Point2D) =>
    toward(tip, before, Math.min(ARROW_HEAD_LENGTH * headScale, distance(tip, before) / 2))
  const line = points.map((p, i) => {
    if (i === 0) return heads === 'both' ? headOf(p, points[1]) : p
    return i === last && heads !== 'none' ? headOf(p, points[last - 1]) : p
  })
  const curve = roundCorners(line, headScale)
  return [
    ...curve.slice(1).map((p, i) => `M ${format(curve[i])} L ${format(p)}`),
    ...(heads === 'none' ? [] : [headPath(points[last - 1], points[last], headScale)]),
    ...(heads === 'both' ? [headPath(points[1], points[0], headScale)] : []),
  ].join(' ')
}
