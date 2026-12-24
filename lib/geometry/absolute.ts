import { fabric } from 'fabric'
import type { Point2D } from './linear'

export interface SceneBox {
  left: number
  top: number
  width: number
  height: number
}

const parentMatrix = (obj: fabric.Object): number[] | null =>
  obj.group ? (obj.group.calcTransformMatrix() as number[]) : null

// 親（グループや複数選択の枠）の座標系の点を、ボード全体の座標へ変換する関数を作る。
// 行列の計算は重いため、同じ要素の点をたくさん変換するときに使い回す
export const createSceneMapper = (obj: fabric.Object): ((p: Point2D) => Point2D) => {
  const matrix = parentMatrix(obj)
  if (!matrix) return (p) => p
  return (p) => {
    const { x, y } = fabric.util.transformPoint(new fabric.Point(p.x, p.y), matrix)
    return { x, y }
  }
}

export const toScenePoint = (obj: fabric.Object, p: Point2D): Point2D => createSceneMapper(obj)(p)

// ボード全体の座標を、オブジェクトの left/top と同じ座標系へ変換する
export const toParentPoint = (obj: fabric.Object, p: Point2D): Point2D => {
  const matrix = parentMatrix(obj)
  if (!matrix) return p
  const inverted = fabric.util.invertTransform(matrix)
  const { x, y } = fabric.util.transformPoint(new fabric.Point(p.x, p.y), inverted)
  return { x, y }
}

export const getSceneCenter = (obj: fabric.Object): Point2D =>
  toScenePoint(obj, obj.getCenterPoint())

// 点をすべて含む、いちばん小さな長方形
export const boxOfPoints = (points: Point2D[]): SceneBox => {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }
}

export const cornersOfBox = ({ left, top, width, height }: SceneBox): Point2D[] => [
  { x: left, y: top },
  { x: left + width, y: top },
  { x: left + width, y: top + height },
  { x: left, y: top + height },
]

// ボード全体の座標での四隅（回転・グループの変形込み、線幅を含む）
export const getSceneCorners = (obj: fabric.Object): Point2D[] => {
  const { x: w, y: h } = (
    obj as unknown as { _getTransformedDimensions: () => Point2D }
  )._getTransformedDimensions()
  const center = obj.getCenterPoint()
  const rad = ((obj.angle ?? 0) * Math.PI) / 180
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([dx, dy]) =>
    toScenePoint(obj, {
      x: center.x + dx * Math.cos(rad) - dy * Math.sin(rad),
      y: center.y + dx * Math.sin(rad) + dy * Math.cos(rad),
    })
  )
}

// ボード全体の座標での外接矩形
export const getSceneBox = (obj: fabric.Object): SceneBox => boxOfPoints(getSceneCorners(obj))

export const unionBoxes = (boxes: SceneBox[]): SceneBox => {
  const left = Math.min(...boxes.map((b) => b.left))
  const top = Math.min(...boxes.map((b) => b.top))
  const right = Math.max(...boxes.map((b) => b.left + b.width))
  const bottom = Math.max(...boxes.map((b) => b.top + b.height))
  return { left, top, width: right - left, height: bottom - top }
}

export const boxCenter = (b: SceneBox): Point2D => ({
  x: b.left + b.width / 2,
  y: b.top + b.height / 2,
})

export const boxContainsPoint = (b: SceneBox, p: Point2D): boolean =>
  p.x >= b.left && p.x <= b.left + b.width && p.y >= b.top && p.y <= b.top + b.height

export const boxContainsBox = (outer: SceneBox, inner: SceneBox): boolean =>
  inner.left >= outer.left &&
  inner.top >= outer.top &&
  inner.left + inner.width <= outer.left + outer.width &&
  inner.top + inner.height <= outer.top + outer.height

export const boxesOverlap = (a: SceneBox, b: SceneBox): boolean =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height

// ボード全体の座標での移動量を、親の回転・拡大を打ち消して適用する
export const moveInScene = (obj: fabric.Object, dx: number, dy: number): void => {
  const from = toParentPoint(obj, { x: 0, y: 0 })
  const to = toParentPoint(obj, { x: dx, y: dy })
  obj.set({ left: (obj.left ?? 0) + to.x - from.x, top: (obj.top ?? 0) + to.y - from.y })
  obj.setCoords()
}
