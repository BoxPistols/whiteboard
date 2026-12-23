import type { fabric } from 'fabric'
import type { Tool } from '@/types'
import { getViewCenter } from '../canvas/viewport'
import { isFrame } from '../frames/frames'
import { boxCenter, getSceneBox, type SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { createTextAt } from '../text/createText'
import { getDrawStyle, placeDrawn, toDrawPoint, toPlaceableTool } from './drawing'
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
// 同じ場所に重ねて置くときにずらす幅。これより近ければ、同じ場所とみなす
const SHIFT = 20

// 押すだけで1つ置ける道具か（ペンと消しゴムは、なぞって使う）
export const isStarterTool = (tool: Tool): tool is StarterTool =>
  tool === 'text' || isBoxTool(tool) || isLineTool(tool)

const createAt = (tool: StarterTool, { x, y }: Point2D): fabric.Object => {
  if (tool === 'text') return createTextAt({ x, y })
  if (isLineTool(tool)) {
    const half = LINE_LENGTH / 2
    return createLinear(tool, { x: x - half, y }, { x: x + half, y }, getDrawStyle())
  }
  const boxTool = toPlaceableTool(tool)
  return createBoxShape(boxTool, boxFromClick(boxTool, { x, y }), getDrawStyle())
}

// 付箋や文字は、書くと右や下へ伸びて中心がずれるため、左上の位置でも比べる
const isSameSpot = (a: SceneBox, b: SceneBox): boolean => {
  const [p, q] = [boxCenter(a), boxCenter(b)]
  return (
    Math.hypot(p.x - q.x, p.y - q.y) < SHIFT || Math.hypot(a.left - b.left, a.top - b.top) < SHIFT
  )
}

// フレームは中身の奥に置くため、フレームどうしだけを比べる
const isTaken = (canvas: fabric.Canvas, obj: fabric.Object): boolean =>
  canvas
    .getObjects()
    .some((o) => isFrame(o) === isFrame(obj) && isSameSpot(getSceneBox(o), getSceneBox(obj)))

// 見えている範囲の中央に、クリックで置くのと同じ大きさで1つ置く。
// 同じ場所に置いてあれば、下のものが隠れないよう、空いている所まで斜めにずらす
export const insertStarter = (
  canvas: fabric.Canvas,
  tool: StarterTool,
  at: Point2D = getViewCenter(canvas)
): void => {
  const obj = createAt(tool, toDrawPoint(at))
  if (isTaken(canvas, obj)) insertStarter(canvas, tool, { x: at.x + SHIFT, y: at.y + SHIFT })
  else placeDrawn(canvas, obj)
}
