import type { fabric } from 'fabric'
import { isInstance } from '../components/nodePaths'
import {
  getOutline,
  isInsideOutline,
  toOutlineSpace,
  type Outline,
} from '../connectors/connectorGeometry'
import { isTouchPointer } from '../dom/pointer'
import { measureFrame } from '../frames/frameHitTest'
import { isFrame } from '../frames/frames'
import { isLinearObject, type Point2D } from '../geometry/linear'
import { distanceToLines } from '../geometry/polyline'
import { isInOpenGroup } from '../groups/groupEditing'
import { getLabelArea } from '../label/labelArea'
import { getParentScale, isOverLineLabel } from '../label/lineLabel'
import type { Hit, Press } from './hitTypes'
import { getVisibleLines, isFilled, visibleChildrenOf } from './visibleLines'

// 押した位置のずれを許す幅（画面上の px）。指は、狙った所から外れやすい
const MOUSE_SLOP_PX = 6
const TOUCH_SLOP_PX = 14
// 画面でこれより小さく見えているものは、塗りが無くても、枠の中のどこでもつかめる
const SMALL_SIDE_PX = 48

const isInBounds = (outline: Outline, point: Point2D, margin = 0): boolean => {
  const { x, y } = toOutlineSpace(outline, point)
  return Math.abs(x) <= outline.halfWidth + margin && Math.abs(y) <= outline.halfHeight + margin
}

const halfSideOf = ({ halfWidth, halfHeight }: Outline): number => Math.min(halfWidth, halfHeight)

const isSmall = (outline: Outline, { zoom }: Press): boolean =>
  halfSideOf(outline) * 2 * zoom < SMALL_SIDE_PX

// 部品はひとまとまりのものとして、複数選択は枠ごと動かせるように、枠の中のどこでも当たりにする
const isWhole = (obj: fabric.Object): boolean => isInstance(obj) || obj.type === 'activeSelection'

const strokeOf = (obj: fabric.Object): number => (obj.strokeWidth ?? 0) * getParentScale(obj)

const distanceToLabel = (obj: fabric.Object, outline: Outline, point: Point2D): number => {
  const area = getLabelArea(obj)
  if (!area) return Infinity
  const { x, y } = toOutlineSpace(outline, point)
  const dx = Math.max(area.left - x, 0, x - area.left - area.width)
  const dy = Math.max(area.top - y, 0, y - area.top - area.height)
  return Math.hypot(dx, dy)
}

// 縁・ペンの線・矢印までの距離（線の太さの分は 0）
const distanceToStroke = (obj: fabric.Object, outline: Outline, point: Point2D): number => {
  const distance = distanceToLines(point, getVisibleLines(obj))
  // 図形の縁は、輪郭から内側へ線の太さの分だけある。ほかの線は、通り道の両側に太さの半分ずつある
  const isEdge = !isLinearObject(obj) && obj.type !== 'path'
  if (isEdge && !isInsideOutline(outline, point)) return distance
  return Math.max(0, distance - (isEdge ? strokeOf(obj) : strokeOf(obj) / 2))
}

const measure = (obj: fabric.Object, press: Press): Hit | null => {
  if (isFrame(obj)) return measureFrame(obj, press)
  const { point, slop } = press
  if (isLinearObject(obj) && isOverLineLabel(obj, point)) return { distance: 0, isCovered: false }
  const outline = getOutline(obj)
  if (!isInBounds(outline, point, slop)) return null
  // 塗りの上では、小さなものほど近いとみなす。大きな図形に重ねた細い線も、線のすぐ横の小さな文字も選べる
  const inside = halfSideOf(outline)
  if (isWhole(obj)) return isInBounds(outline, point) ? { distance: inside, isCovered: true } : null
  if (obj.type === 'group') {
    const hit = findNearest(visibleChildrenOf(obj), press)
    if (hit) return hit
  } else if (!isLinearObject(obj) && isFilled(obj)) {
    if (isInsideOutline(outline, point)) return { distance: inside, isCovered: true }
  } else {
    const distance = Math.min(
      distanceToStroke(obj, outline, point),
      distanceToLabel(obj, outline, point)
    )
    if (distance <= slop) return { distance, isCovered: false }
    if (isLinearObject(obj)) return null
  }
  return isSmall(outline, press) && isInBounds(outline, point)
    ? { distance: inside, isCovered: false }
    : null
}

// 手前から順に見て、見えている所にいちばん近いものを選ぶ。塗りの奥は隠れて見えないため、そこで止める
const findNearest = (
  objects: fabric.Object[],
  press: Press
): (Hit & { obj: fabric.Object }) | null => {
  let nearest: (Hit & { obj: fabric.Object }) | null = null
  for (let i = objects.length - 1; i >= 0; i -= 1) {
    const hit = measure(objects[i], press)
    if (hit && hit.distance < (nearest?.distance ?? Infinity)) {
      nearest = { ...hit, obj: objects[i] }
    }
    if (hit?.isCovered) return nearest && { ...nearest, isCovered: true }
  }
  return nearest
}

// 塗りのあるものと小さなものの、すぐ外側か
const isBeside = (obj: fabric.Object, press: Press): boolean => {
  if (isFrame(obj) || isLinearObject(obj) || obj.type === 'activeSelection') return false
  const outline = getOutline(obj)
  const margin = isSmall(outline, press) ? press.slop : press.slop / 2
  if (!isInBounds(outline, press.point, margin)) return false
  if (isSmall(outline, press) || isInstance(obj)) return true
  if (obj.type === 'group') return visibleChildrenOf(obj).some((child) => isBeside(child, press))
  return isFilled(obj) && distanceToLines(press.point, getVisibleLines(obj)) <= margin
}

const findBeside = (objects: fabric.Object[], press: Press): fabric.Object | undefined => {
  // 塗りのあるフレームの奥は、隠れて見えない
  const cover = objects.findLastIndex((obj) => isFrame(obj) && measureFrame(obj, press)?.isCovered)
  return objects.slice(cover + 1).findLast((obj) => isBeside(obj, press))
}

const pressAt = (canvas: fabric.Canvas, point: Point2D): Press => {
  const zoom = canvas.getZoom()
  return { canvas, point, zoom, slop: (isTouchPointer() ? TOUCH_SLOP_PX : MOUSE_SLOP_PX) / zoom }
}

// 押した位置（ボードの座標）の要素を、候補の中から選ぶ。何にも当たらないときは、
// 選択中のもの（selected）の枠の中、ほかのもののすぐ外側の順に探す
export const pickObject = (
  canvas: fabric.Canvas,
  objects: fabric.Object[],
  point: Point2D,
  selected: fabric.Object[] = []
): fabric.Object | undefined => {
  const press = pressAt(canvas, point)
  return (
    findNearest(objects, press)?.obj ??
    selected.find((obj) => !isLinearObject(obj) && isInBounds(getOutline(obj), point)) ??
    findBeside(objects, press)
  )
}

// いま操作できる要素か（ロックしたものと、開いているグループの外のものは除く）
export const isReachable = (canvas: fabric.Canvas, obj: fabric.Object): boolean =>
  obj.visible !== false && !!obj.evented && isInOpenGroup(canvas, obj)

const reachableObjects = (
  canvas: fabric.Canvas,
  isCandidate: (obj: fabric.Object) => boolean
): fabric.Object[] =>
  canvas
    .getObjects()
    .filter((obj) => !obj.excludeFromExport && isReachable(canvas, obj) && isCandidate(obj))

// 指定した位置（ボードの座標）にある要素。
// ツールの状態に関係なく調べられる（描くツールの間は、fabric 側の判定が止まっているため）
export const objectAt = (
  canvas: fabric.Canvas,
  point: Point2D,
  isCandidate: (obj: fabric.Object) => boolean = () => true
): fabric.Object | null => pickObject(canvas, reachableObjects(canvas, isCandidate), point) ?? null

// なぞっている位置にある要素。押したときと違い、塗りのあるもののすぐ外側は含めない
// （なぞっていない隣の要素まで拾わないように）
export const objectUnder = (
  canvas: fabric.Canvas,
  point: Point2D,
  isCandidate: (obj: fabric.Object) => boolean
): fabric.Object | null =>
  findNearest(reachableObjects(canvas, isCandidate), pressAt(canvas, point))?.obj ?? null

// 要素の上（線なら、線の近くか文字の上）か
export const isOverObject = (canvas: fabric.Canvas, obj: fabric.Object, point: Point2D): boolean =>
  isLinearObject(obj)
    ? pickObject(canvas, [obj], point) === obj
    : isInsideOutline(getOutline(obj), point)

// ロックした要素のうち、押した位置にあるもの。見えている所に当たらなければ、囲んでいるものを返す
export const lockedObjectAt = (canvas: fabric.Canvas, point: Point2D): fabric.Object | null => {
  const locked = canvas
    .getObjects()
    .filter((obj) => !obj.selectable && !obj.excludeFromExport && obj.visible !== false)
  return (
    pickObject(canvas, locked, point) ??
    locked.findLast((obj) => isOverObject(canvas, obj, point)) ??
    null
  )
}
