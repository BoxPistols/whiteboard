import type { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'

// 押した位置（ボードの座標）と、ずれを許す幅（ボードの長さ）
export interface Press {
  canvas: fabric.Canvas
  point: Point2D
  zoom: number
  slop: number
}

export interface Hit {
  // 見えている所までの距離（ボードの長さ）
  distance: number
  // 塗りで奥が隠れているか
  isCovered: boolean
}
