import type { fabric } from 'fabric'
import { isInstance } from '../components/nodePaths'
import {
  getOutline,
  isInsideOutline,
  toOutlineSpace,
  type Outline,
} from '../connectors/connectorGeometry'
import {
  boxesOverlap,
  boxOfPoints,
  cornersOfBox,
  getSceneBox,
  type SceneBox,
} from '../geometry/absolute'
import { isLinearObject } from '../geometry/linear'
import { linesTouchBox } from '../geometry/polyline'
import { getLabelArea } from '../label/labelArea'
import { getVisibleLines, isFilled, visibleChildrenOf } from './visibleLines'

const isOverLabel = (obj: fabric.Object, outline: Outline, box: SceneBox): boolean => {
  const area = getLabelArea(obj)
  const local = boxOfPoints(cornersOfBox(box).map((p) => toOutlineSpace(outline, p)))
  return !!area && boxesOverlap(area, local)
}

// 囲んだ範囲が、見えている所に触れているか。
// 塗りの無い図形の内側だけを囲んだときに、まわりの図形まで選ばないようにする
export const isTouchedByBox = (obj: fabric.Object, box: SceneBox): boolean => {
  if (isInstance(obj)) return true
  if (obj.type === 'group') {
    return visibleChildrenOf(obj).some(
      (child) => boxesOverlap(getSceneBox(child), box) && isTouchedByBox(child, box)
    )
  }
  if (linesTouchBox(getVisibleLines(obj), box)) return true
  if (isLinearObject(obj)) return false
  const outline = getOutline(obj)
  const isAround = isInsideOutline(outline, { x: box.left, y: box.top })
  return (isFilled(obj) && isAround) || isOverLabel(obj, outline, box)
}
