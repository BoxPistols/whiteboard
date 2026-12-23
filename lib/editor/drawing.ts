import type { fabric } from 'fabric'
import type { CanvasEvent } from '../canvas/events'
import { isFrame } from '../frames/frames'
import type { Point2D } from '../geometry/linear'
import { isSticky } from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { startTextEditing } from '../text/inlineEditor'
import { isTextObject } from '../text/textTypes'
import { getBoardColor, toneOf } from './boardTone'
import type { DrawStyle } from './shapeFactory'

const PRIMARY_BUTTON = 1
// 指やマウスが少しぶれても、クリックとして扱う距離（画面上の px）
const CLICK_DISTANCE_PX = 4

export const isPrimaryDown = (event: CanvasEvent): boolean =>
  !event.button || event.button === PRIMARY_BUTTON

export const isClickDistance = (canvas: fabric.Canvas, a: Point2D, b: Point2D): boolean =>
  Math.hypot(a.x - b.x, a.y - b.y) * canvas.getZoom() < CLICK_DISTANCE_PX

export const getDrawStyle = (): DrawStyle => {
  const state = useCanvasStore.getState()
  const background = getBoardColor(state)
  return { defaults: state.styleDefaults, theme: toneOf(background), background }
}

// 描くときの位置。グリッドへの吸着がオンなら、線の交点に合わせる
export const toDrawPoint = ({ x, y }: Point2D): Point2D => {
  const { gridSnapEnabled, gridSize } = useCanvasStore.getState()
  if (!gridSnapEnabled || !(gridSize > 0)) return { x, y }
  return { x: Math.round(x / gridSize) * gridSize, y: Math.round(y / gridSize) * gridSize }
}

// 1つ描いたら選択ツールに戻る（ツールを固定しているときは、そのまま続けて描ける）
export const finishTool = (): void => {
  const { isToolLocked, setSelectedTool } = useCanvasStore.getState()
  if (!isToolLocked) setSelectedTool('select')
}

// 描き終えた要素をボードに加えて、選択ツールへ戻る。付箋と文字は、そのまま書き始められる
export const placeDrawn = (canvas: fabric.Canvas, obj: fabric.Object): void => {
  const { addFrame, insertObjects } = useCanvasStore.getState()
  const isText = isTextObject(obj)
  // ほかの要素を囲んで描いた図形は、その奥に置いてある
  const drawnAt = canvas.getObjects().indexOf(obj)
  const isBehind = drawnAt >= 0 && drawnAt < canvas.getObjects().length - 1
  finishTool()
  if (isFrame(obj)) addFrame(obj)
  // 文字は、書き終えたときに記録する（何も書かなければ、何も残らない）
  else insertObjects([obj], { record: !isText, ...(isBehind && { index: drawnAt }) })
  if (isText || isSticky(obj)) startTextEditing(canvas, obj)
}
