import { fabric } from 'fabric'
import { ARROW_HEAD_LENGTH, ARROW_HEAD_WIDTH } from '../canvasUtils'
import { getScenePoints, headsOf } from '../connectors/connectors'
import { boxOfPoints, getSceneBox, unionBoxes, type SceneBox } from '../geometry/absolute'
import { isLinearObject, type Point2D } from '../geometry/linear'
import { getLabelSize, type TextSize } from './shapeLabel'

// 文字のまわりの余白。この範囲の線は描かない
const PADDING_X = 6
const PADDING_Y = 2
// 文字の両側に残る線がこれより短くなるときは、線の脇に置く
const MIN_VISIBLE_LENGTH = 8
// 脇に置いた文字と、線の間に空ける距離
const BESIDE_GAP = 2

// 線の上の文字が占める範囲（余白を含む）。線やグループが傾いていても、文字は水平に置く
export interface LineLabelArea {
  center: Point2D
  halfWidth: number
  halfHeight: number
  // 文字の拡大率（線がグループの中にあるときは、グループの拡大率）
  scale: number
  // 文字の所で線を切るか（脇に置いた文字では切らない）
  isOnLine: boolean
}

export const getParentScale = ({ group }: fabric.Object): number => {
  if (!group) return 1
  const [a, b, c, d] = group.calcTransformMatrix() as number[]
  return Math.sqrt(Math.abs(a * d - b * c))
}

interface LabelSegment {
  a: Point2D
  b: Point2D
  // 矢じりの倍率（この区間に矢じりが無ければ 0）
  headScale: number
}

// 文字を載せる区間。かぎ形の線では、いちばん長い所
const findLabelSegment = (obj: fabric.Object): LabelSegment => {
  const points = getScenePoints(obj)
  const last = points.length - 1
  const lengthAt = (i: number) =>
    Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  let longest = 1
  for (let i = 2; i <= last; i += 1) if (lengthAt(i) > lengthAt(longest)) longest = i
  const { start, end } = headsOf(obj)
  const hasHead = (longest === 1 && start) || (longest === last && end)
  return {
    a: points[longest - 1],
    b: points[longest],
    headScale: hasHead ? (obj.data?.headScale ?? 1) : 0,
  }
}

// 文字の置き場所を決める。線が短くて文字に隠れてしまうときは、横向きの線では上に、縦向きの線では右に置く
const placeOn = (obj: fabric.Object, size: TextSize): LineLabelArea => {
  const { a, b, headScale: ownHeadScale } = findLabelSegment(obj)
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const dir = length > 0 ? { x: (b.x - a.x) / length, y: (b.y - a.y) / length } : { x: 1, y: 0 }
  const scale = getParentScale(obj)
  const area = {
    halfWidth: (size.width / 2 + PADDING_X) * scale,
    halfHeight: (size.height / 2 + PADDING_Y) * scale,
    scale,
  }
  const headScale = ownHeadScale * scale
  const hidden = Math.min(area.halfWidth / Math.abs(dir.x), area.halfHeight / Math.abs(dir.y))
  if (length / 2 - hidden >= headScale * ARROW_HEAD_LENGTH + MIN_VISIBLE_LENGTH) {
    return { ...area, center: middle, isOnLine: true }
  }
  const isFlat = Math.abs(dir.x) >= Math.abs(dir.y)
  const sign = (isFlat ? dir.x : dir.y) > 0 ? 1 : -1
  const side = { x: dir.y * sign, y: -dir.x * sign }
  const thickness = Math.max((obj.strokeWidth ?? 0) * scale, headScale * ARROW_HEAD_WIDTH)
  const distance =
    Math.abs(side.x) * area.halfWidth +
    Math.abs(side.y) * area.halfHeight +
    thickness / 2 +
    BESIDE_GAP
  const center = { x: middle.x + side.x * distance, y: middle.y + side.y * distance }
  return { ...area, center, isOnLine: false }
}

export const getLineLabelArea = (obj: fabric.Object): LineLabelArea | null => {
  const size = getLabelSize(obj)
  return size && isLinearObject(obj) ? placeOn(obj, size) : null
}

const childrenOf = (obj: fabric.Object): fabric.Object[] =>
  obj.type === 'group' || obj.type === 'activeSelection' ? (obj as fabric.Group).getObjects() : []

// 線の上の文字の四隅。グループなら、中の線のものをすべて返す
export const getLineLabelCorners = (obj: fabric.Object): Point2D[] => {
  const area = getLineLabelArea(obj)
  if (!area) return childrenOf(obj).flatMap(getLineLabelCorners)
  const { center, halfWidth, halfHeight } = area
  return [
    { x: center.x - halfWidth, y: center.y - halfHeight },
    { x: center.x + halfWidth, y: center.y - halfHeight },
    { x: center.x + halfWidth, y: center.y + halfHeight },
    { x: center.x - halfWidth, y: center.y + halfHeight },
  ]
}

export const isOverLineLabel = (obj: fabric.Object, point: Point2D): boolean => {
  const area = getLineLabelArea(obj)
  return (
    !!area &&
    Math.abs(point.x - area.center.x) <= area.halfWidth &&
    Math.abs(point.y - area.center.y) <= area.halfHeight
  )
}

// 実際に描かれる範囲。線からはみ出す文字まで含める
export const getPaintedBox = (obj: fabric.Object): SceneBox => {
  const corners = getLineLabelCorners(obj)
  const box = getSceneBox(obj)
  return corners.length > 0 ? unionBoxes([box, boxOfPoints(corners)]) : box
}
