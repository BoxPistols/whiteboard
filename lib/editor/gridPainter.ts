import type { fabric } from 'fabric'

export interface GridStyle {
  size: number
  color: string
  // 0〜100
  opacity: number
}

// 縮小して線が詰まってきたら、間引いてこの間隔より狭くならないようにする（画面上の px）
const MIN_GAP_PX = 8

// ボードの背景に、位置合わせのためのグリッドを描く
export const drawGrid = (
  canvas: fabric.Canvas,
  ctx: CanvasRenderingContext2D,
  { size, color, opacity }: GridStyle
): void => {
  const [zoom, , , , x, y] = canvas.viewportTransform ?? [1, 0, 0, 1, 0, 0]
  let gap = size * zoom
  if (!(gap > 0)) return
  while (gap < MIN_GAP_PX) gap *= 2
  const width = canvas.getWidth()
  const height = canvas.getHeight()
  ctx.save()
  ctx.beginPath()
  for (let at = ((x % gap) + gap) % gap; at <= width; at += gap) {
    ctx.moveTo(at, 0)
    ctx.lineTo(at, height)
  }
  for (let at = ((y % gap) + gap) % gap; at <= height; at += gap) {
    ctx.moveTo(0, at)
    ctx.lineTo(width, at)
  }
  ctx.globalAlpha = opacity / 100
  ctx.strokeStyle = color
  ctx.lineWidth = 0.5
  ctx.stroke()
  ctx.restore()
}
