import type { fabric } from 'fabric'
import { toScreen } from '../canvas/viewport'
import { SELECTION_COLOR } from '../editor/uiColors'
import { isFrame } from '../frames/frames'
import type { Point2D } from '../geometry/linear'
import { isInOpenGroup } from '../groups/groupEditing'
import {
  ANCHOR_SIDES,
  getOutline,
  getOutlinePoints,
  getSidePoint,
  isInsideOutline,
  type Outline,
} from './connectorGeometry'
import type { AnchorSide, ConnectorEnd } from './connectorTypes'
import { canConnectTo } from './connectors'

export interface Connection {
  target: fabric.Object
  end: ConnectorEnd
}

// 輪郭のすぐ外側でもつながる距離と、四辺の点に吸い付く距離（画面上の px）
const EDGE_MARGIN_PX = 12
const SIDE_SNAP_PX = 20
// 小さい図形では、中央（自動）を狙う余地を残す
const SIDE_SNAP_RATIO = 0.35

const ANCHOR_RADIUS = 4
const ACTIVE_ANCHOR_RADIUS = 6
const HINT_LINE_WIDTH = 2

const nearestSide = (outline: Outline, point: Point2D, zoom: number): AnchorSide | undefined => {
  const limit = Math.min(
    SIDE_SNAP_PX / zoom,
    Math.min(outline.halfWidth, outline.halfHeight) * 2 * SIDE_SNAP_RATIO
  )
  const [best] = ANCHOR_SIDES.map((side) => {
    const p = getSidePoint(outline, side)
    return { side, distance: Math.hypot(p.x - point.x, p.y - point.y) }
  }).sort((a, b) => a.distance - b.distance)
  return best.distance <= limit ? best.side : undefined
}

// 線の端を置こうとしている位置で、つながる相手を探す
export const findConnection = (
  canvas: fabric.Canvas,
  point: Point2D,
  skip?: fabric.Object | null
): Connection | null => {
  const zoom = canvas.getZoom()
  const margin = EDGE_MARGIN_PX / zoom
  const target = [...canvas.getObjects()].reverse().find((obj) => {
    if (obj === skip || !canConnectTo(obj) || !isInOpenGroup(canvas, obj)) return false
    const outline = getOutline(obj)
    if (!isInsideOutline(outline, point, margin)) return false
    // フレームは中に描くことが多いため、縁の近くだけを相手にする
    return !isFrame(obj) || !isInsideOutline(outline, point, -margin)
  })
  if (!target?.data?.id) return null
  const side = nearestSide(getOutline(target), point, zoom)
  return { target, end: { id: target.data.id, ...(side && { side }) } }
}

const hints = new WeakMap<fabric.Canvas, Connection>()

// つながる相手を画面で示す（null で消す）
export const showConnection = (canvas: fabric.Canvas, connection: Connection | null): void => {
  const current = hints.get(canvas)
  if (!connection && !current) return
  if (connection) hints.set(canvas, connection)
  else hints.delete(canvas)
  canvas.requestRenderAll()
}

const strokePoints = (ctx: CanvasRenderingContext2D, points: Point2D[]): void => {
  ctx.beginPath()
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
  ctx.closePath()
  ctx.stroke()
}

export const drawConnection = (canvas: fabric.Canvas, ctx: CanvasRenderingContext2D): void => {
  const hint = hints.get(canvas)
  if (!hint) return
  const outline = getOutline(hint.target)
  ctx.save()
  ctx.strokeStyle = SELECTION_COLOR
  ctx.lineWidth = HINT_LINE_WIDTH
  strokePoints(
    ctx,
    getOutlinePoints(outline).map((p) => toScreen(canvas, p))
  )
  ANCHOR_SIDES.forEach((side) => {
    const isActive = hint.end.side === side
    const p = toScreen(canvas, getSidePoint(outline, side))
    ctx.beginPath()
    ctx.arc(p.x, p.y, isActive ? ACTIVE_ANCHOR_RADIUS : ANCHOR_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = isActive ? SELECTION_COLOR : '#ffffff'
    ctx.fill()
    ctx.stroke()
  })
  ctx.restore()
}
