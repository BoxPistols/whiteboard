import type { fabric } from 'fabric'
import { parseColor } from '../colorUtils'
import { getOutline, getOutlinePoints } from '../connectors/connectorGeometry'
import { getSceneEndpoints } from '../connectors/connectors'
import { isLinearObject, type Point2D } from '../geometry/linear'
import { getPathLines } from '../geometry/polyline'
import { getLineLabelCorners } from '../label/lineLabel'
import { isTextObject } from '../text/textTypes'

export const visibleChildrenOf = (group: fabric.Object): fabric.Object[] =>
  (group as fabric.Group).getObjects().filter((child) => child.visible !== false)

// 中まで塗られていて、奥が見えないか。文字と画像は、枠の中のどこも同じように扱う
export const isFilled = (obj: fabric.Object): boolean => {
  if (isTextObject(obj) || obj.type === 'image') return true
  return typeof obj.fill === 'string' ? parseColor(obj.fill).alpha > 0 : !!obj.fill
}

const close = (points: Point2D[]): Point2D[] => [...points, ...points.slice(0, 1)]

// 線として見えている所。図形の縁・ペンの線・矢印（上の文字の範囲も含む）を、ボードの座標の折れ線で返す
export const getVisibleLines = (obj: fabric.Object): Point2D[][] => {
  if (isLinearObject(obj)) return [getSceneEndpoints(obj), close(getLineLabelCorners(obj))]
  if (obj.type === 'path') return getPathLines(obj)
  return [close(getOutlinePoints(getOutline(obj)))]
}
