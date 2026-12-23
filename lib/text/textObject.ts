import { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'
import { LABEL_FONT_FAMILY, LABEL_LINE_HEIGHT } from '../label/shapeLabel'
import { measureUnwrappedWidth } from '../label/smartWrap'

// これより長い文章は、読みやすい幅で折り返す（文字サイズ 20px のとき）
const MAX_AUTO_WIDTH = 480
const BASE_FONT_SIZE = 20
const MIN_AUTO_WIDTH = 8

interface TextStyle {
  fill: string
  fontSize: number
  theme: 'light' | 'dark'
}

const ANCHORS = { left: 'left', center: 'center', right: 'right' } as const

// 書いた長さに合わせて幅を決める。揃えの向きに応じて、左端・中央・右端のどれかを動かさない
export const fitTextWidth = (obj: fabric.Object): void => {
  if (obj.type !== 'textbox' || !obj.data?.isAutoWidth) return
  const textbox = obj as fabric.Textbox
  const limit = MAX_AUTO_WIDTH * Math.max(1, (textbox.fontSize ?? BASE_FONT_SIZE) / BASE_FONT_SIZE)
  const natural = Math.ceil(measureUnwrappedWidth(textbox)) + 1
  const width = Math.max(MIN_AUTO_WIDTH, Math.min(limit, natural))
  if (Math.abs((textbox.width ?? 0) - width) < 0.5) return
  const anchor = ANCHORS[textbox.textAlign as keyof typeof ANCHORS] ?? 'left'
  const point = textbox.translateToOriginPoint(textbox.getCenterPoint(), anchor, 'top')
  textbox.set({ width })
  textbox.setPositionByOrigin(point, anchor, 'top')
  textbox.setCoords()
}

// width を渡すと、その幅で折り返す文字になる
export const createTextObject = (
  point: Point2D,
  style: TextStyle,
  options: { text?: string; width?: number } = {}
): fabric.Textbox => {
  const { text = '', width } = options
  const textbox = new fabric.Textbox(text, {
    left: point.x,
    top: point.y,
    width: width ?? MIN_AUTO_WIDTH,
    minWidth: MIN_AUTO_WIDTH,
    fontSize: style.fontSize,
    fontFamily: LABEL_FONT_FAMILY,
    lineHeight: LABEL_LINE_HEIGHT,
    fill: style.fill,
    splitByGrapheme: true,
    data: {
      id: crypto.randomUUID(),
      isAutoWidth: width === undefined,
      baseFill: style.fill,
      baseTheme: style.theme,
    },
  } as fabric.ITextboxOptions)
  fitTextWidth(textbox)
  return textbox
}
