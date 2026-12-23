import type { fabric } from 'fabric'
import { rememberChosen } from '../editor/chosenColor'
import type { Theme } from '../editor/palette'
import type { LabelAlign } from '../label/labelTypes'
import {
  canHaveLabel,
  createLabel,
  hasLabelStyle,
  markDirty,
  resolveLabelFill,
  setLabel,
} from '../label/shapeLabel'
import { fitTextWidth } from './textObject'
import { isTextObject } from './textTypes'

// 文字だけの要素と、図形の中や線の上の文字を、同じ形で読み書きするための値
export interface TextStyle {
  text?: string
  fontSize?: number
  textFill?: string
  textAlign?: LabelAlign
  bold?: boolean
}

const isBoldWeight = (weight: string | number | undefined): boolean =>
  weight === 'bold' || Number(weight) >= 600

export const readTextStyle = (obj: fabric.Object): TextStyle | null => {
  if (isTextObject(obj)) {
    return {
      text: obj.text ?? '',
      fontSize: (obj.fontSize ?? 0) * (obj.scaleY ?? 1),
      textFill: typeof obj.fill === 'string' ? obj.fill : undefined,
      textAlign: (obj.textAlign as LabelAlign) ?? 'left',
      bold: isBoldWeight(obj.fontWeight),
    }
  }
  if (!hasLabelStyle(obj)) return null
  const label = createLabel(obj)
  return {
    text: label.text,
    fontSize: label.fontSize,
    textFill: resolveLabelFill(obj),
    textAlign: label.align,
    bold: !!label.bold,
  }
}

export const writeTextStyle = (
  obj: fabric.Object,
  patch: TextStyle,
  // いまのボードの明るさ
  theme: Theme
): void => {
  const { text, fontSize, textFill, textAlign, bold } = patch
  if (isTextObject(obj)) {
    obj.set({
      ...(text !== undefined && { text }),
      ...(fontSize !== undefined && { fontSize, scaleX: 1, scaleY: 1 }),
      ...(textFill !== undefined && { fill: textFill }),
      ...(textAlign !== undefined && { textAlign }),
      ...(bold !== undefined && { fontWeight: bold ? 'bold' : 'normal' }),
    })
    if (textFill !== undefined) {
      rememberChosen(obj, 'fill', textFill, theme)
    }
    fitTextWidth(obj)
    markDirty(obj)
    return
  }
  if (!canHaveLabel(obj) || (!hasLabelStyle(obj) && !text)) return
  setLabel(obj, {
    ...(text !== undefined && { text }),
    ...(fontSize !== undefined && { fontSize }),
    ...(textFill !== undefined && { fill: textFill, baseFill: textFill, baseTheme: theme }),
    ...(textAlign !== undefined && { align: textAlign }),
    ...(bold !== undefined && { bold }),
  })
}
