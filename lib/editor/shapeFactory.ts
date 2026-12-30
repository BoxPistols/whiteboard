import { fabric } from 'fabric'
import type { Tool } from '@/types'
import { DEFAULT_MOSAIC_SIZE, MOSAIC_FILL } from '../canvas/mosaic'
import { createArrowObject, createArrowPathData, type LineHeads } from '../canvasUtils'
import { createFrame } from '../frames/frames'
import type { SceneBox } from '../geometry/absolute'
import { setLinearEndpoints, type Point2D } from '../geometry/linear'
import { createPolygonPoints, setPolygonSize, type PolygonShape } from '../geometry/polygon'
import type { StyleDefaults } from '../slices/styleDefaultsSlice'
import { getDefaultBackground } from '../slices/themeSlice'
import { chosenColorData } from './chosenColor'
import { lineStyle, shapeStyle } from './drawStyle'
import { SHAPE_RADIUS, type Theme } from './palette'
import { createSticky, STICKY_SIZE } from './sticky'
import { fitToBoard } from './themeColors'

export type BoxTool =
  | 'rectangle'
  | 'circle'
  | 'diamond'
  | 'triangle'
  | 'frame'
  | 'sticky'
  | 'mosaic'
export type LineTool = 'line' | 'arrow'

export interface DrawStyle {
  defaults: StyleDefaults
  // ボードの明るさ。画面の明暗とは限らない
  theme: Theme
  // ボードの色。省くと、明るさごとの初期色
  background?: string
}

interface DragOptions {
  isSquare: boolean
  isCentered: boolean
}

// ドラッグせず、クリックだけで置くときの大きさ
const CLICK_SIZES: Record<BoxTool, { width: number; height: number }> = {
  rectangle: { width: 160, height: 96 },
  circle: { width: 120, height: 120 },
  diamond: { width: 160, height: 120 },
  triangle: { width: 140, height: 120 },
  mosaic: { width: 160, height: 96 },
  frame: { width: 480, height: 320 },
  sticky: { width: STICKY_SIZE, height: STICKY_SIZE },
}

export const isBoxTool = (tool: Tool): tool is BoxTool => tool in CLICK_SIZES
export const isLineTool = (tool: Tool): tool is LineTool => tool === 'line' || tool === 'arrow'

export const boxFromClick = (tool: BoxTool, center: Point2D): SceneBox => {
  const { width, height } = CLICK_SIZES[tool]
  return { left: center.x - width / 2, top: center.y - height / 2, width, height }
}

// 押した点から今の点までの範囲。Shift で正方形、Alt で押した点を中心にする
export const boxFromDrag = (
  start: Point2D,
  current: Point2D,
  { isSquare, isCentered }: DragOptions
): SceneBox => {
  let width = Math.abs(current.x - start.x)
  let height = Math.abs(current.y - start.y)
  if (isSquare) width = height = Math.max(width, height)
  if (isCentered) {
    return { left: start.x - width, top: start.y - height, width: width * 2, height: height * 2 }
  }
  return {
    left: current.x >= start.x ? start.x : start.x - width,
    top: current.y >= start.y ? start.y : start.y - height,
    width,
    height,
  }
}

const createMosaic = (): fabric.Rect =>
  new fabric.Rect({
    fill: MOSAIC_FILL,
    strokeWidth: 0,
    data: {
      id: crypto.randomUUID(),
      type: 'mosaic',
      mosaicSize: DEFAULT_MOSAIC_SIZE,
      ...chosenColorData('fill', MOSAIC_FILL, 'both'),
    },
  })

const createByTool = (tool: BoxTool, { defaults, theme }: DrawStyle): fabric.Object => {
  if (tool === 'frame') return createFrame({ left: 0, top: 0, width: 1, height: 1 }, '', theme)
  if (tool === 'sticky') return createSticky({ x: 0, y: 0 }, defaults.stickyColor)
  if (tool === 'mosaic') return createMosaic()
  const { data: colors, ...style } = shapeStyle(defaults, theme)
  const data = { id: crypto.randomUUID(), ...colors }
  if (tool === 'rectangle') {
    return new fabric.Rect({ ...style, rx: SHAPE_RADIUS, ry: SHAPE_RADIUS, data })
  }
  if (tool === 'circle') return new fabric.Ellipse({ ...style, rx: 0, ry: 0, data })
  return new fabric.Polygon(createPolygonPoints(tool as PolygonShape, 1, 1), {
    ...style,
    strokeLineJoin: 'round',
    data: { ...data, type: tool },
  })
}

// 枠が線の太さより小さいときも、図形は残す
const MIN_SIZE = 1

// 枠線まで含めた外形を、box に合わせる
export const setShapeBox = (obj: fabric.Object, box: SceneBox): void => {
  const stroke = obj.strokeWidth ?? 0
  const width = Math.max(MIN_SIZE, box.width - stroke)
  const height = Math.max(MIN_SIZE, box.height - stroke)
  if (obj.type === 'ellipse') (obj as fabric.Ellipse).set({ rx: width / 2, ry: height / 2 })
  else if (obj.type === 'polygon') setPolygonSize(obj, width, height)
  else obj.set({ width, height })
  if (obj.data?.type === 'sticky') obj.data = { ...obj.data, minHeight: height }
  obj.set({ left: box.left, top: box.top })
  obj.setCoords()
}

export const createBoxShape = (tool: BoxTool, box: SceneBox, style: DrawStyle): fabric.Object => {
  const obj = createByTool(tool, style)
  fitToBoard(obj, style.background ?? getDefaultBackground(style.theme))
  setShapeBox(obj, box)
  return obj
}

export const createLinear = (
  tool: LineTool,
  start: Point2D,
  end: Point2D,
  { defaults, theme, background = getDefaultBackground(theme) }: DrawStyle
): fabric.Path => {
  const { ink, strokeWidth } = lineStyle(defaults, theme)
  const heads: LineHeads = tool === 'arrow' ? 'end' : 'none'
  const line = createArrowObject(createArrowPathData(1, 1, heads), {
    stroke: ink.color,
    strokeWidth: Math.max(1, strokeWidth),
    fill: ink.color,
    strokeLineCap: 'round',
    data: {
      id: crypto.randomUUID(),
      type: 'arrow',
      heads,
      ...(defaults.lineShape === 'elbow' && { elbow: { points: [] } }),
      ...chosenColorData('stroke', ink.color, ink.tone),
    },
  })
  fitToBoard(line, background)
  setLinearEndpoints(line, start, end)
  return line
}
