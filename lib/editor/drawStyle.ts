import type { fabric } from 'fabric'
import type { StyleDefaults } from '../slices/styleDefaultsSlice'
import { chosenColorData, type ChosenColor } from './chosenColor'
import {
  DEFAULT_PEN_WIDTH,
  DEFAULT_STROKE_WIDTH,
  LINE_STROKE,
  SHAPE_FILL,
  SHAPE_STROKE,
  type Theme,
} from './palette'

interface ShapePaint {
  fill: string
  stroke: string
  strokeWidth: number
  // 選んだ色と、選んだときの明るさ
  data: NonNullable<fabric.Object['data']>
}

interface InkPaint {
  ink: ChosenColor
  strokeWidth: number
}

// 前回選んだスタイルを引き継ぎ、まだ選んでいないものはボードの明るさに合わせた初期色にする。
// 色は選んだときのまま返すため、いまのボードに合わせるのは、要素を作った後に行う（fitToBoard）
export const shapeStyle = (defaults: StyleDefaults, tone: Theme): ShapePaint => {
  const { tones = {} } = defaults
  const fill = defaults.fill || SHAPE_FILL[tone]
  const stroke = defaults.stroke || SHAPE_STROKE[tone]
  return {
    fill,
    stroke,
    strokeWidth: defaults.strokeWidth,
    data: {
      ...chosenColorData('fill', fill, (defaults.fill && tones.fill) || tone),
      ...chosenColorData('stroke', stroke, (defaults.stroke && tones.stroke) || tone),
    },
  }
}

const chosenInk = (
  color: string | undefined,
  chosenIn: Theme | undefined,
  tone: Theme
): ChosenColor => (color ? { color, tone: chosenIn ?? tone } : { color: LINE_STROKE[tone], tone })

export const lineStyle = (defaults: StyleDefaults, tone: Theme): InkPaint => ({
  ink: chosenInk(defaults.lineStroke, defaults.tones?.lineStroke, tone),
  strokeWidth: defaults.lineWidth ?? DEFAULT_STROKE_WIDTH,
})

export const penStyle = (defaults: StyleDefaults, tone: Theme): InkPaint => ({
  ink: chosenInk(defaults.penStroke, defaults.tones?.penStroke, tone),
  strokeWidth: defaults.penWidth ?? DEFAULT_PEN_WIDTH,
})
