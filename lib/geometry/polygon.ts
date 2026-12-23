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

// 拡大率ではなく頂点の座標を組み直して大きさを変える（線幅を変形させないため）
export const setPolygonSize = (obj: fabric.Object, width: number, height: number): void => {
  const polygon = obj as fabric.Polygon & { pathOffset: Point2D }
  const fx = width / Math.max(MIN_SIZE, polygon.width ?? 0)
  const fy = height / Math.max(MIN_SIZE, polygon.height ?? 0)
  const { pathOffset } = polygon
  polygon.set({
    points: (polygon.points ?? []).map((p) => new fabric.Point(p.x * fx, p.y * fy)),
    width,
    height,
    scaleX: 1,
    scaleY: 1,
  })
  polygon.pathOffset = new fabric.Point(pathOffset.x * fx, pathOffset.y * fy)
}
