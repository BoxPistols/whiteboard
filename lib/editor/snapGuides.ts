import type { fabric } from 'fabric'
import type { SnapGuide } from '../snapping'
import type { SpacingGuide } from '../spacingSnap'
import { GUIDE_COLOR } from './uiColors'

const TICK_PX = 4
const LABEL_FONT = '11px Arial, sans-serif'
const LABEL_GAP_PX = 4
// 線がにじまないよう、画素の中心に合わせる
const crisp = (v: number) => Math.round(v) + 0.5

interface Segment {
  isVertical: boolean
  pos: number
  start: number
  end: number
}

const toSegment = (canvas: fabric.Canvas, g: SnapGuide | SpacingGuide): Segment => {
  const v = canvas.viewportTransform ?? [1, 0, 0, 1, 0, 0]
  const isVertical = g.orientation === 'v'
  const [along, across] = isVertical ? [v[5], v[4]] : [v[4], v[5]]
  return {
    isVertical,
    pos: crisp(g.pos * v[0] + across),
    start: g.start * v[0] + along,
    end: g.end * v[0] + along,
  }
}

const strokeSegment = (ctx: CanvasRenderingContext2D, { isVertical, pos, start, end }: Segment) => {
  ctx.beginPath()
  if (isVertical) {
    ctx.moveTo(pos, start)
    ctx.lineTo(pos, end)
  } else {
    ctx.moveTo(start, pos)
    ctx.lineTo(end, pos)
  }
  ctx.stroke()
}

// lines は位置がそろう線、gaps は等しくなった間隔や大きさ（数値つき）
export interface SnapGuides {
  lines: SnapGuide[]
  gaps?: SpacingGuide[]
}

const shown = new WeakMap<fabric.Canvas, SnapGuides>()

// 吸着の案内を出す（null で消す）
export const showSnapGuides = (canvas: fabric.Canvas, guides: SnapGuides | null): void => {
  if (guides) shown.set(canvas, guides)
  else if (!shown.delete(canvas)) return
  canvas.requestRenderAll()
}

export const drawSnapGuides = (canvas: fabric.Canvas): void => {
  const guides = shown.get(canvas)
  if (!guides) return
  const { lines, gaps = [] } = guides
  const ctx = canvas.getContext()
  ctx.save()
  ctx.strokeStyle = GUIDE_COLOR
  ctx.fillStyle = GUIDE_COLOR
  ctx.lineWidth = 1
  ctx.font = LABEL_FONT
  lines.forEach((g) => strokeSegment(ctx, toSegment(canvas, g)))
  gaps.forEach((g) => {
    const segment = toSegment(canvas, g)
    const { isVertical, pos, start, end } = segment
    strokeSegment(ctx, segment)
    ;[start, end].forEach((at) =>
      strokeSegment(ctx, {
        isVertical: !isVertical,
        pos: crisp(at),
        start: pos - TICK_PX,
        end: pos + TICK_PX,
      })
    )
    const label = String(Math.round(g.end - g.start))
    const middle = (start + end) / 2
    if (isVertical) ctx.fillText(label, pos + LABEL_GAP_PX, middle + LABEL_GAP_PX)
    else ctx.fillText(label, middle - ctx.measureText(label).width / 2, pos - LABEL_GAP_PX)
  })
  ctx.restore()
}
