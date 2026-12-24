import { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'
import { getLineLabelArea } from '../label/lineLabel'
import {
  createLabel,
  getLabelBox,
  getLabelCenterY,
  hasLabelText,
  LABEL_LINE_HEIGHT,
  layoutLabel,
} from '../label/shapeLabel'
import { isTextObject } from './textTypes'

interface TextPlacement {
  center: Point2D
  angle: number
  scaleX: number
  scaleY: number
}

interface TextInternals {
  calcTextWidth: () => number
}

// 文字が描かれている場所と向き。図形の中の文字は図形と一緒に傾き、線の上の文字はいつも水平になる。
// 図形自身の拡大率は文字に掛からないため、親の分だけを使う
export const getTextPlacement = (node: fabric.Object, textHeight: number): TextPlacement => {
  const area = getLineLabelArea(node)
  if (area) return { center: area.center, angle: 0, scaleX: area.scale, scaleY: area.scale }
  const { angle, scaleX, scaleY, translateX, translateY } = fabric.util.qrDecompose(
    node.calcTransformMatrix() as number[]
  ) as Record<'angle' | 'scaleX' | 'scaleY' | 'translateX' | 'translateY', number>
  if (isTextObject(node)) {
    return { center: { x: translateX, y: translateY }, angle, scaleX, scaleY }
  }
  const kx = scaleX / (node.scaleX || 1)
  const ky = scaleY / (node.scaleY || 1)
  const offset = getLabelCenterY(node, textHeight) * ky
  const rad = (angle * Math.PI) / 180
  const center = {
    x: translateX - Math.sin(rad) * offset,
    y: translateY + Math.cos(rad) * offset,
  }
  return { center, angle, scaleX: kx, scaleY: ky }
}

// 図形の中の文字から point までの距離（ボードの座標）。文字の上なら 0。
// まだ何も書いていない図形では、書き始めるカーソルの位置から測る
export const getLabelDistance = (shape: fabric.Object, point: Point2D): number => {
  const { fontSize, align } = createLabel(shape)
  const layout = hasLabelText(shape) ? layoutLabel(shape) : null
  const width = layout ? (layout as unknown as TextInternals).calcTextWidth() : 0
  const height = layout?.height ?? fontSize * LABEL_LINE_HEIGHT
  const { center, angle, scaleX, scaleY } = getTextPlacement(shape, height)
  const { x, y } = fabric.util.rotatePoint(
    new fabric.Point(point.x, point.y),
    new fabric.Point(center.x, center.y),
    (-angle * Math.PI) / 180
  )
  const space = (getLabelBox(shape).width - width) / 2
  const shift = align === 'left' ? -space : align === 'right' ? space : 0
  const dx = Math.abs(x - center.x - shift * scaleX) - (width * scaleX) / 2
  const dy = Math.abs(y - center.y) - (height * scaleY) / 2
  return Math.hypot(Math.max(0, dx), Math.max(0, dy))
}
