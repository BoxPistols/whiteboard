import type { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'

// 端からこの幅に入るか、外へ出たら、画面を送る（画面上の px）
const EDGE_PX = 24
// 端の上か外側にいるときの速さ（1秒あたりの、画面上の px）
const MAX_SPEED = 800

type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>

// 端への近さ。0 は離れている、-1 は左・上の端か外側、1 は右・下の端か外側
const closenessOf = (position: number, start: number, end: number): number => {
  const before = (start + EDGE_PX - position) / EDGE_PX
  const after = (position - end + EDGE_PX) / EDGE_PX
  return before > 0 ? -Math.min(1, before) : Math.max(0, Math.min(1, after))
}

const measure = ({ x, y }: Point2D, { left, top, right, bottom }: Edges): Point2D => ({
  x: closenessOf(x, left, right),
  y: closenessOf(y, top, bottom),
})

const relax = (rest: number, closeness: number): number =>
  rest * closeness > 0 ? Math.sign(rest) * Math.min(Math.abs(rest), Math.abs(closeness)) : 0

const speedOf = (closeness: number, rest: number): number => {
  const room = 1 - Math.abs(rest)
  return room > 0 ? (MAX_SPEED * (closeness - rest)) / room : 0
}

// 1回の操作の間、画面を送る速さ（1秒あたりの px）を求める関数を作る。端に近いほど速い。
// 端の近くで押し始めたときは、そこよりさらに端へ寄った分だけを数え、触っただけでは送らない
export const trackEdges = (start: Point2D, board: Edges) => {
  let rest = measure(start, board)
  return (point: Point2D, edges: Edges): Point2D => {
    const closeness = measure(point, edges)
    rest = { x: relax(rest.x, closeness.x), y: relax(rest.y, closeness.y) }
    return { x: speedOf(closeness.x, rest.x), y: speedOf(closeness.y, rest.y) }
  }
}

const panning = new WeakSet<fabric.Canvas>()

export const setEdgePanning = (canvas: fabric.Canvas, isActive: boolean): void => {
  if (isActive) panning.add(canvas)
  else panning.delete(canvas)
}

// 端まで引いて、画面を送っている途中か。通り過ぎる要素に吸い付いて震えないようにするのに使う
export const isEdgePanning = (canvas: fabric.Canvas): boolean => panning.has(canvas)
