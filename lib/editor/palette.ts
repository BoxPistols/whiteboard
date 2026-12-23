import type { StyleDefaults } from '../slices/styleDefaultsSlice'

export type Theme = 'light' | 'dark'

interface ColorPair {
  light: string
  dark: string
}

// 新しく描く要素の初期色。テーマを切り替えたら対の色へ置き換える
export const SHAPE_FILL: ColorPair = { light: '#FFFFFF', dark: '#3A3A3F' }
export const SHAPE_STROKE: ColorPair = { light: '#57575C', dark: '#B4B4BA' }
export const LINE_STROKE: ColorPair = { light: '#3F3F44', dark: '#D0D0D6' }
export const FRAME_FILL: ColorPair = { light: '#FFFFFF', dark: '#2C2C2F' }
export const FRAME_STROKE: ColorPair = { light: '#CFCFD4', dark: '#505056' }

export const SHAPE_COLOR_PAIRS = [SHAPE_FILL, SHAPE_STROKE, LINE_STROKE]
export const FRAME_COLOR_PAIRS = [FRAME_FILL, FRAME_STROKE]

export const DEFAULT_STROKE_WIDTH = 2
export const DEFAULT_PEN_WIDTH = 3
export const DEFAULT_FONT_SIZE = 20
export const SHAPE_RADIUS = 8

interface PaintStyle {
  stroke: string
  strokeWidth: number
}

// 前回選んだスタイルを引き継ぎ、まだ選んでいないものはテーマに合わせた初期色にする
export const shapeStyle = (
  defaults: StyleDefaults,
  theme: Theme
): PaintStyle & { fill: string } => ({
  fill: defaults.fill || SHAPE_FILL[theme],
  stroke: defaults.stroke || SHAPE_STROKE[theme],
  strokeWidth: defaults.strokeWidth,
})

export const lineStyle = (defaults: StyleDefaults, theme: Theme): PaintStyle => ({
  stroke: defaults.lineStroke || LINE_STROKE[theme],
  strokeWidth: defaults.lineWidth ?? DEFAULT_STROKE_WIDTH,
})

export const penStyle = (defaults: StyleDefaults, theme: Theme): PaintStyle => ({
  stroke: defaults.penStroke || LINE_STROKE[theme],
  strokeWidth: defaults.penWidth ?? DEFAULT_PEN_WIDTH,
})
