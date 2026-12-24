import type { Point2D } from '../geometry/linear'

// 点を順に結んだ線を描く。isClosed なら、最後に始点へ戻る
export const strokePoints = (
  ctx: CanvasRenderingContext2D,
  points: Point2D[],
  isClosed = true
): void => {
  ctx.beginPath()
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  if (isClosed) ctx.closePath()
  ctx.stroke()
}

// ボードより十分に大きい範囲
export const CLIP_EXTENT = 100_000

// 点を結んだ範囲の中には、この後の描画が掛からないようにする
export const clipOutside = (ctx: CanvasRenderingContext2D, points: Point2D[]): void => {
  ctx.beginPath()
  ctx.rect(-CLIP_EXTENT, -CLIP_EXTENT, CLIP_EXTENT * 2, CLIP_EXTENT * 2)
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  ctx.closePath()
  ctx.clip('evenodd')
}
