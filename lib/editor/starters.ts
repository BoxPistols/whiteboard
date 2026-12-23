import type { fabric } from 'fabric'
import type { Tool } from '@/types'
import { getViewCenter } from '../canvas/viewport'
import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'
import { createTextAt } from '../text/createText'
import { getDrawStyle, placeDrawn, toDrawPoint } from './drawing'
import { moveToOpenSpot, SPOT_STEP } from './openSpot'
import {
  boxFromClick,
  createBoxShape,
  createLinear,
  isBoxTool,
  isLineTool,
  type BoxTool,
  type LineTool,
} from './shapeFactory'

export type StarterTool = BoxTool | LineTool | 'text'

const LINE_LENGTH = 160

// 押すだけで1つ置ける道具か（ペンと消しゴムは、なぞって使う）
export const isStarterTool = (tool: Tool): tool is StarterTool =>
  tool === 'text' || isBoxTool(tool) || isLineTool(tool)

const createAt = (tool: StarterTool, { x, y }: Point2D): fabric.Object => {
  if (tool === 'text') return createTextAt({ x, y })
  if (isLineTool(tool)) {
    const half = LINE_LENGTH / 2
    return createLinear(tool, { x: x - half, y }, { x: x + half, y }, getDrawStyle())
  }
  return createBoxShape(tool, boxFromClick(tool, { x, y }), getDrawStyle())
}

// グリッドに合わせて置く設定なら、ずらした先も線の交点にする
const getStep = (): number => {
  const { gridSnapEnabled, gridSize } = useCanvasStore.getState()
  if (!gridSnapEnabled || !(gridSize > 0)) return SPOT_STEP
  return Math.ceil(SPOT_STEP / gridSize) * gridSize
}

// 見えている範囲の中央に、クリックで置くのと同じ大きさで1つ置く。
// 同じ場所に置いてあれば、下のものが隠れないよう、空いている所まで斜めにずらす
export const insertStarter = (
  canvas: fabric.Canvas,
  tool: StarterTool,
  at: Point2D = getViewCenter(canvas)
): void => {
  const obj = createAt(tool, toDrawPoint(at))
  moveToOpenSpot(canvas, [obj], getStep())
  placeDrawn(canvas, obj)
}
