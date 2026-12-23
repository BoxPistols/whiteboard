import type { fabric } from 'fabric'
import { strokePoints } from '../canvas/paint'
import { toScreen } from '../canvas/viewport'
import { HANDLE_FILL, SELECTION_COLOR } from '../editor/uiColors'
import { isFrame } from '../frames/frames'
import { boxContainsBox, getSceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { isInOpenGroup } from '../groups/groupEditing'
import {
  ANCHOR_SIDES,
  fromRelative,
  getOutline,
  getOutlinePoints,
  getSidePoint,
  isInsideOutline,
  nearestOnOutline,
  toRelative,
  type Outline,
} from './connectorGeometry'
import type { AnchorSide, ConnectorEnd } from './connectorTypes'
import { canConnectTo, indexTargets, setConnectorEnd } from './connectors'

export interface Connection {
  target: fabric.Object
  end: ConnectorEnd
  // 縁の近くではなく、相手の中で離したか
  isInside: boolean
}

export interface LineConnections {
  start: Connection | null
  end: Connection | null
}

// 輪郭のすぐ外側でもつながる距離と、四辺の点に吸い付く距離（画面上の px）
const EDGE_MARGIN_PX = 12
const SIDE_SNAP_PX = 20
// 小さい図形では、中央（自動）を狙う余地を残す
const SIDE_SNAP_RATIO = 0.35
// 短い辺がこれより大きいもの（元の大きさと、画面での大きさの両方）は、中のどこを指したかに意味がある
const LARGE_SIDE = 240
const LARGE_SIDE_PX = 160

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

const isLarge = ({ halfWidth, halfHeight }: Outline, zoom: number): boolean => {
  const side = Math.min(halfWidth, halfHeight) * 2
  return side >= LARGE_SIDE && side * zoom >= LARGE_SIDE_PX
}

// 相手のどこにつなぐか。四辺の点の近くならその点、大きなものなら指した所、小さなものなら自動
const chooseEnd = (
  target: fabric.Object,
  point: Point2D,
  zoom: number
): Omit<Connection, 'target'> => {
  const outline = getOutline(target)
  const id = target.data?.id ?? ''
  const side = nearestSide(outline, point, zoom)
  if (side) return { end: { id, side }, isInside: false }
  const isInside = isInsideOutline(outline, point, -EDGE_MARGIN_PX / zoom)
  if (!isLarge(outline, zoom)) return { end: { id }, isInside }
  const at = toRelative(outline, isInside ? point : nearestOnOutline(outline, point))
  return { end: { id, at }, isInside }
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
  return target ? { target, ...chooseEnd(target, point, zoom) } : null
}

// もうつながっている端を、相手と一緒に読み取る
export const readConnection = (
  canvas: fabric.Canvas,
  end: ConnectorEnd | undefined
): Connection | null => {
  const target = end && indexTargets(canvas).get(end.id)
  if (!target) return null
  const { side, at } = end
  const outline = getOutline(target)
  const isOnEdge =
    !!at && !isInsideOutline(outline, fromRelative(outline, at), -EDGE_MARGIN_PX / canvas.getZoom())
  return { target, end, isInside: !side && !isOnEdge }
}

// 反対の端の相手が、この端の相手の上に載っているか（カードの中の図形から、カードの空いた所へ引いたとき）
const isBeneath = (connection: Connection, other: Connection): boolean =>
  connection.isInside && boxContainsBox(getSceneBox(connection.target), getSceneBox(other.target))

// 両端の相手を見比べて、つながない端を外す。1つの図形の中に引いた下線や区切り線は、どちらの端もつながない
export const settleConnections = ({ start, end }: LineConnections): LineConnections => {
  if (!start || !end) return { start, end }
  if (start.target === end.target) return { start: null, end: null }
  return {
    start: isBeneath(start, end) ? null : start,
    end: isBeneath(end, start) ? null : end,
  }
}

export const applyConnections = (line: fabric.Object, { start, end }: LineConnections): void => {
  setConnectorEnd(line, 'start', start?.end)
  setConnectorEnd(line, 'end', end?.end)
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
  if (hint.end.at) {
    const p = toScreen(canvas, fromRelative(outline, hint.end.at))
    ctx.beginPath()
    ctx.arc(p.x, p.y, ACTIVE_ANCHOR_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = SELECTION_COLOR
    ctx.fill()
    // 青い図形や画像の上でも見えるように縁取る
    ctx.strokeStyle = HANDLE_FILL
    ctx.stroke()
  }
  ctx.restore()
}
