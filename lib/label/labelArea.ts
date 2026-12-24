import type { fabric } from 'fabric'
import type { SceneBox } from '../geometry/absolute'
import { isLinearObject } from '../geometry/linear'
import { getParentScale } from './lineLabel'
import { createLabel, getLabelCenterY, hasLabelText, layoutLabel } from './shapeLabel'

interface TextInternals {
  calcTextWidth: () => number
}

// 図形の中の文字が占める範囲。図形の中心からの、図形の傾きに沿った位置で返す
export const getLabelArea = (obj: fabric.Object): SceneBox | null => {
  if (!hasLabelText(obj) || isLinearObject(obj)) return null
  const textbox = layoutLabel(obj)
  const { width: room = 0, height = 0 } = textbox
  const width = (textbox as unknown as TextInternals).calcTextWidth()
  const { align } = createLabel(obj)
  const left = align === 'left' ? -room / 2 : align === 'right' ? room / 2 - width : -width / 2
  const scale = getParentScale(obj)
  return {
    left: left * scale,
    top: (getLabelCenterY(obj, height) - height / 2) * scale,
    width: width * scale,
    height: height * scale,
  }
}
