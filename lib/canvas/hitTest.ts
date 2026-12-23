import type { fabric } from 'fabric'
import { getOutline, isInsideOutline } from '../connectors/connectorGeometry'
import { getSceneEndpoints } from '../connectors/connectors'
import { distanceToSegment, isLinearObject, type Point2D } from '../geometry/linear'
import { internalsOf } from './internals'
import { toScene, toScreen } from './viewport'

// 線の近く（画面上の px）をクリックしても、線を選べるようにする許容幅
const LINE_TOLERANCE_PX = 6

export const hitsLine = (canvas: fabric.Canvas, obj: fabric.Object, pointer: Point2D): boolean => {
  const zoom = canvas.getZoom()
  const distance = distanceToSegment(toScene(canvas, pointer), ...getSceneEndpoints(obj)) * zoom
  return distance <= LINE_TOLERANCE_PX + ((obj.strokeWidth ?? 0) * zoom) / 2
}

export const isLineHit = (
  canvas: fabric.Canvas,
  obj: fabric.Object,
  pointer: Point2D
): boolean | undefined => (isLinearObject(obj) ? hitsLine(canvas, obj, pointer) : undefined)

// 指定した位置（ボードの座標）にある、いちばん手前の要素。
// ツールの状態に関係なく調べられる（描くツールの間は、fabric 側の判定が止まっているため）
export const objectAt = (
  canvas: fabric.Canvas,
  point: Point2D,
  isCandidate: (obj: fabric.Object) => boolean = () => true
): fabric.Object | null => {
  const internals = internalsOf(canvas)
  const pointer = toScreen(canvas, point)
  return (
    [...canvas.getObjects()]
      .reverse()
      .find(
        (obj) =>
          !obj.excludeFromExport &&
          isCandidate(obj) &&
          internals._checkTarget(pointer, obj, pointer)
      ) ?? null
  )
}

// ロックした要素のうち、いちばん手前のもの（fabric の判定の対象から外れるため、輪郭から直接調べる）
export const lockedObjectAt = (canvas: fabric.Canvas, point: Point2D): fabric.Object | null =>
  [...canvas.getObjects()].reverse().find((obj) => {
    if (obj.selectable || obj.excludeFromExport || obj.visible === false) return false
    return isLinearObject(obj)
      ? hitsLine(canvas, obj, toScreen(canvas, point))
      : isInsideOutline(getOutline(obj), point)
  }) ?? null
