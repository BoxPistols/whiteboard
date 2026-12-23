export type Theme = 'light' | 'dark'

export interface ColorPair {
  light: string
  dark: string
}

// 新しく描く要素の初期色。テーマを切り替えたら対の色へ置き換える
export const SHAPE_FILL: ColorPair = { light: '#FFFFFF', dark: '#3A3A3F' }
export const SHAPE_STROKE: ColorPair = { light: '#57575C', dark: '#B4B4BA' }
export const LINE_STROKE: ColorPair = { light: '#3F3F44', dark: '#D0D0D6' }
export const FRAME_FILL: ColorPair = { light: '#FFFFFF', dark: '#2C2C2F' }
export const FRAME_STROKE: ColorPair = { light: '#CFCFD4', dark: '#505056' }

export const SHAPE_COLOR_PAIRS = { fill: [SHAPE_FILL], stroke: [SHAPE_STROKE, LINE_STROKE] }
export const FRAME_COLOR_PAIRS = { fill: [FRAME_FILL], stroke: [FRAME_STROKE] }

export const DEFAULT_STROKE_WIDTH = 2
export const DEFAULT_PEN_WIDTH = 3
export const DEFAULT_FONT_SIZE = 20
export const SHAPE_RADIUS = 8
