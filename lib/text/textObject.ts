import { fabric } from 'fabric'
import { chosenColorData } from '../editor/chosenColor'
import type { Theme } from '../editor/palette'
import type { Point2D } from '../geometry/linear'
import { LABEL_FONT_FAMILY, LABEL_LINE_HEIGHT } from '../label/shapeLabel'
import { measureAutoWidth, measureUnwrappedWidth } from '../label/smartWrap'

// これより長い文章は、読みやすい幅で折り返す（文字サイズ 20px のとき）
const MAX_AUTO_WIDTH = 480
// 大きく拡大した画面で書いても、これより狭くは折り返さない（同じく 20px のとき）
const MIN_WRAP_WIDTH = 160
const BASE_FONT_SIZE = 20
const MIN_AUTO_WIDTH = 8
// 画面に収まる幅で折り返すときに、左右に残す余白（画面上の px）
const SCREEN_MARGIN = 20

interface TextStyle {
  fill: string
  fontSize: number
  bold?: boolean
  // 色を選んだときの、ボードの明るさ
  theme: Theme
}

interface TextObjectOptions {
  text?: string
  width?: number
  // 置く先のボード
  canvas?: fabric.StaticCanvas | null
}

const ANCHORS = { left: 'left', center: 'center', right: 'right' } as const

const isAutoWidthText = (obj: fabric.Object): obj is fabric.Textbox =>
  obj.type === 'textbox' && !!obj.data?.isAutoWidth

// 折り返す幅は、大きな文字ほど広くする
const getWrapScale = ({ fontSize = BASE_FONT_SIZE }: fabric.Textbox): number =>
  Math.max(1, fontSize / BASE_FONT_SIZE)

// 書いた長さに合わせて幅を決める。揃えの向きに応じて、左端・中央・右端のどれかを動かさない
export const fitTextWidth = (textbox: fabric.Object): void => {
  if (!isAutoWidthText(textbox)) return
  const limit = (textbox.data?.wrapWidth ?? MAX_AUTO_WIDTH) * getWrapScale(textbox)
  const width = Math.max(MIN_AUTO_WIDTH, measureAutoWidth(textbox, limit))
  if (Math.abs((textbox.width ?? 0) - width) < 0.5) return
  const anchor = ANCHORS[textbox.textAlign as keyof typeof ANCHORS] ?? 'left'
  const point = textbox.translateToOriginPoint(textbox.getCenterPoint(), anchor, 'top')
  textbox.set({ width })
  textbox.setPositionByOrigin(point, anchor, 'top')
  textbox.setCoords()
}

// 打った文字を、画面に収まる幅で折り返す。
// 一度折り返した文字は、ほかの画面や倍率で書き足しても、組み直さずにその幅を保つ
export const fitTypedText = (
  textbox: fabric.Object,
  canvas: fabric.StaticCanvas | null | undefined = textbox.canvas
): void => {
  if (!isAutoWidthText(textbox)) return
  const { wrapWidth, ...data } = textbox.data ?? {}
  const scale = getWrapScale(textbox)
  const screenWidth = canvas ? (canvas.getWidth() - SCREEN_MARGIN * 2) / canvas.getZoom() : Infinity
  const roomy = Math.max(MIN_WRAP_WIDTH, screenWidth / scale, (textbox.width ?? 0) / scale)
  const limit = wrapWidth ?? Math.min(MAX_AUTO_WIDTH, roomy)
  const isWrapped = measureUnwrappedWidth(textbox) + 1 > limit * scale
  textbox.data = isWrapped && limit < MAX_AUTO_WIDTH ? { ...data, wrapWidth: limit } : data
  fitTextWidth(textbox)
}

// width を渡すと、その幅で折り返す文字になる
export const createTextObject = (
  point: Point2D,
  style: TextStyle,
  { text = '', width, canvas }: TextObjectOptions = {}
): fabric.Textbox => {
  const textbox = new fabric.Textbox(text, {
    left: point.x,
    top: point.y,
    width: width ?? MIN_AUTO_WIDTH,
    minWidth: MIN_AUTO_WIDTH,
    fontSize: style.fontSize,
    fontWeight: style.bold ? 'bold' : 'normal',
    fontFamily: LABEL_FONT_FAMILY,
    lineHeight: LABEL_LINE_HEIGHT,
    fill: style.fill,
    splitByGrapheme: true,
    data: {
      id: crypto.randomUUID(),
      isAutoWidth: width === undefined,
      ...chosenColorData('fill', style.fill, style.theme),
    },
  } as fabric.ITextboxOptions)
  fitTypedText(textbox, canvas)
  return textbox
}
