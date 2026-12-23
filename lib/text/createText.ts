import type { fabric } from 'fabric'
import { getBoardColor, toneOf } from '../editor/boardTone'
import { DEFAULT_FONT_SIZE } from '../editor/palette'
import { fitToBoard } from '../editor/themeColors'
import type { Point2D } from '../geometry/linear'
import { LABEL_LINE_HEIGHT, pickReadableTextColor } from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { createTextObject } from './textObject'

interface TextOptions {
  text?: string
  // 指定すると、その幅で折り返す文字になる
  width?: number
}

// 前回選んだ色・大きさ・太字で文字を作る。色をまだ選んでいなければ、背景に合う色にする
export const createTextAt = (point: Point2D, options: TextOptions = {}): fabric.Textbox => {
  const state = useCanvasStore.getState()
  const { styleDefaults, fabricCanvas } = state
  const background = getBoardColor(state)
  const fontSize = styleDefaults.fontSize ?? DEFAULT_FONT_SIZE
  const fill = styleDefaults.textFill || pickReadableTextColor(null, background)
  const theme = (styleDefaults.textFill && styleDefaults.tones?.textFill) || toneOf(background)
  // クリックで置くときは、1行目の中央がクリックした高さにくるようにする
  const top = options.width === undefined ? point.y - (fontSize * LABEL_LINE_HEIGHT) / 2 : point.y
  const text = createTextObject(
    { x: point.x, y: top },
    { fill, fontSize, bold: styleDefaults.bold, theme },
    { ...options, canvas: fabricCanvas }
  )
  fitToBoard(text, background)
  return text
}
