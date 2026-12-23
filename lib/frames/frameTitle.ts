import type { fabric } from 'fabric'
import { getDimming } from '../canvas/renderHooks'
import { boxToScreen } from '../canvas/viewport'
import { SELECTION_TEXT_ON_DARK, SELECTION_TEXT_ON_LIGHT } from '../editor/uiColors'
import { getSceneBox, type SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { pickReadableTextColor, TEXT_ON_LIGHT } from '../label/shapeLabel'
import { isFrame } from './frames'

// 見出しは拡大率によらず同じ大きさで、フレームの左上の外側に出す（単位は画面上の px）
const TITLE_FONT = '12px Arial, sans-serif'
export const FRAME_TITLE_HEIGHT = 22
const TITLE_BASELINE = 7
const TITLE_OPACITY = 0.72
const MIN_TITLE_WIDTH = 24
const ELLIPSIS = '…'

const widths = new Map<string, number>()

const measure = (ctx: CanvasRenderingContext2D, text: string): number => {
  const cached = widths.get(text)
  if (cached !== undefined) return cached
  ctx.save()
  ctx.font = TITLE_FONT
  const { width } = ctx.measureText(text)
  ctx.restore()
  widths.set(text, width)
  return width
}

const fitTitle = (ctx: CanvasRenderingContext2D, name: string, limit: number): string => {
  if (measure(ctx, name) <= limit) return name
  let end = name.length
  while (end > 0 && measure(ctx, name.slice(0, end) + ELLIPSIS) > limit) end -= 1
  return end > 0 ? name.slice(0, end) + ELLIPSIS : ''
}

// 見出しの範囲（画面上の座標）
export const getTitleBox = (canvas: fabric.Canvas, frame: fabric.Object): SceneBox | null => {
  const box = boxToScreen(canvas, getSceneBox(frame))
  if (box.width < MIN_TITLE_WIDTH) return null
  const title = fitTitle(canvas.getContext(), frame.data?.name ?? '', box.width)
  if (!title) return null
  return {
    left: box.left,
    top: box.top - FRAME_TITLE_HEIGHT,
    width: Math.min(box.width, measure(canvas.getContext(), title)),
    height: FRAME_TITLE_HEIGHT,
  }
}

export const isOnTitle = (canvas: fabric.Canvas, frame: fabric.Object, p: Point2D): boolean => {
  const box = getTitleBox(canvas, frame)
  return (
    !!box &&
    p.x >= box.left &&
    p.x <= box.left + box.width &&
    p.y >= box.top &&
    p.y <= box.top + box.height
  )
}

export const drawFrameTitles = (canvas: fabric.Canvas, ctx: CanvasRenderingContext2D): void => {
  const selected = new Set(canvas.getActiveObjects())
  const color = pickReadableTextColor(null, canvas.backgroundColor)
  const selectedColor = color === TEXT_ON_LIGHT ? SELECTION_TEXT_ON_LIGHT : SELECTION_TEXT_ON_DARK
  canvas
    .getObjects()
    .filter((o) => isFrame(o) && o.visible !== false)
    .forEach((frame) => {
      const box = getTitleBox(canvas, frame)
      if (!box) return
      const isSelected = selected.has(frame)
      ctx.save()
      ctx.font = TITLE_FONT
      ctx.fillStyle = isSelected ? selectedColor : color
      ctx.globalAlpha = (isSelected ? 1 : TITLE_OPACITY) * getDimming(frame)
      ctx.fillText(
        fitTitle(ctx, frame.data?.name ?? '', Math.max(box.width, 1) + 0.5),
        box.left,
        box.top + FRAME_TITLE_HEIGHT - TITLE_BASELINE
      )
      ctx.restore()
    })
}
