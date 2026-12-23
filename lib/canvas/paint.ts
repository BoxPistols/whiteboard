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
