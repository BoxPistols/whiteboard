import { fabric } from 'fabric'
import type { Point2D } from './linear'

const MIN_SIZE = 0.001

export type PolygonShape = 'diamond' | 'triangle'

// 図形の幅と高さを 1 とした頂点
const UNIT_POINTS: Record<PolygonShape, Point2D[]> = {
  diamond: [
    { x: 0.5, y: 0 },
    { x: 1, y: 0.5 },
    { x: 0.5, y: 1 },
    { x: 0, y: 0.5 },
  ],
  triangle: [
    { x: 0.5, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
}

export const createPolygonPoints = (
  shape: PolygonShape,
  width: number,
  height: number
): Point2D[] => UNIT_POINTS[shape].map((p) => ({ x: p.x * width, y: p.y * height }))

const shapeOf = (data: fabric.Object['data']): PolygonShape | null =>
  data?.type === 'diamond' || data?.type === 'triangle' ? data.type : null

// 拡大率ではなく頂点の座標を組み直して大きさを変える（線幅を変形させないため）。
// 種類の分かる図形は、いまの頂点を伸ばさずに作り直す（一度でもつぶれると、伸ばしても戻らないため）
export const setPolygonSize = (obj: fabric.Object, width: number, height: number): void => {
  const polygon = obj as fabric.Polygon & { pathOffset: Point2D }
  const shape = shapeOf(obj.data)
  const fx = width / Math.max(MIN_SIZE, polygon.width ?? 0)
  const fy = height / Math.max(MIN_SIZE, polygon.height ?? 0)
  const { points = [], pathOffset } = polygon
  const next = shape
    ? createPolygonPoints(shape, width, height)
    : points.map((p) => ({ x: p.x * fx, y: p.y * fy }))
  polygon.set({
    points: next.map((p) => new fabric.Point(p.x, p.y)),
    width,
    height,
    scaleX: 1,
    scaleY: 1,
  })
  polygon.pathOffset = shape
    ? new fabric.Point(width / 2, height / 2)
    : new fabric.Point(pathOffset.x * fx, pathOffset.y * fy)
}

interface PolygonNode {
  points?: unknown
  width?: unknown
  height?: unknown
  data?: fabric.Object['data']
}

const extentOf = (values: number[]): number => Math.max(...values) - Math.min(...values)

// 以前の版で描いたときに頂点がつぶれた図形を、保存されている大きさから作り直す。
// fabric は、開くときに頂点から大きさを測るため、そのままでは線や点になる
export const repairPolygon = <T extends PolygonNode>(node: T): T => {
  const shape = shapeOf(node.data)
  const { points, width, height } = node
  if (!shape || !Array.isArray(points) || typeof width !== 'number' || typeof height !== 'number') {
    return node
  }
  const isIntact =
    Math.abs(extentOf(points.map((p) => p.x)) - width) < 1 &&
    Math.abs(extentOf(points.map((p) => p.y)) - height) < 1
  return isIntact ? node : { ...node, points: createPolygonPoints(shape, width, height) }
}
