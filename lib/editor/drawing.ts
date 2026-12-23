import type { fabric } from 'fabric'
import type { CanvasEvent } from '../canvas/events'
import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'
import type { DrawStyle } from './shapeFactory'

const PRIMARY_BUTTON = 1
// 指やマウスが少しぶれても、クリックとして扱う距離（画面上の px）
const CLICK_DISTANCE_PX = 4

export const isPrimaryDown = (event: CanvasEvent): boolean =>
  !event.button || event.button === PRIMARY_BUTTON

export const isClickDistance = (canvas: fabric.Canvas, a: Point2D, b: Point2D): boolean =>
  Math.hypot(a.x - b.x, a.y - b.y) * canvas.getZoom() < CLICK_DISTANCE_PX

export const getDrawStyle = (): DrawStyle => {
  const { styleDefaults, theme } = useCanvasStore.getState()
  return { defaults: styleDefaults, theme }
}

// 描くときの位置。グリッドへの吸着がオンなら、線の交点に合わせる
export const getDrawPoint = (canvas: fabric.Canvas, e: Event): Point2D => {
  const { x, y } = canvas.getPointer(e)
  const { gridSnapEnabled, gridSize } = useCanvasStore.getState()
  if (!gridSnapEnabled || !(gridSize > 0)) return { x, y }
  return { x: Math.round(x / gridSize) * gridSize, y: Math.round(y / gridSize) * gridSize }
}

// 1つ描いたら選択ツールに戻る（ツールを固定しているときは、そのまま続けて描ける）
export const finishTool = (): void => {
  const { isToolLocked, setSelectedTool } = useCanvasStore.getState()
  if (!isToolLocked) setSelectedTool('select')
}
