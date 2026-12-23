import type { fabric } from 'fabric'
import { objectAt } from '../canvas/hitTest'
import { toScene, toScreen } from '../canvas/viewport'
import { fromOutlineSpace, getOutline, toOutlineSpace } from '../connectors/connectorGeometry'
import { isOnTitle } from '../frames/frameTitle'
import { isFrame } from '../frames/frames'
import { getLinearEndpoints, isLinearObject, type Point2D } from '../geometry/linear'

// つかめる大きさと、小さく見えている要素でも本体をつかめるように残しておく幅（画面上の px）
interface Grip {
  size: number
  body: number
}

// つまみを並べる枠。線と矢印は、両端を結ぶ高さ 0 の枠とみなす
interface HandleFrame {
  center: Point2D
  angle: number
  width: number
  height: number
}

export const HANDLE_SIZE = 9
const MOUSE_GRIP: Grip = { size: HANDLE_SIZE, body: 15 }
const TOUCH_GRIP: Grip = { size: 28, body: 44 }
// 辺のつまみを出す、辺の長さと、もう一方の辺の長さ（画面上の px）。
// 短い辺では角のつまみと重なり、細い要素では本体を隠してしまう
const MIN_SIDE_PX = 36
const MIN_THICKNESS_PX = 24

// 枠から離して置くつまみ（回転）か
const isDetached = ({ offsetX, offsetY }: fabric.Control): boolean => offsetX !== 0 || offsetY !== 0

const getHandleFrame = (obj: fabric.Object): HandleFrame => {
  if (!isLinearObject(obj)) {
    const { center, angle, halfWidth, halfHeight } = getOutline(obj)
    return { center, angle, width: halfWidth * 2, height: halfHeight * 2 }
  }
  const [from, to] = getLinearEndpoints(obj)
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  return {
    center: { x: from.x + dx / 2, y: from.y + dy / 2 },
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
    width: Math.hypot(dx, dy),
    height: 0,
  }
}

// つまみが、枠の内側へ入ってよい幅。枠の内側は、移動のために空けておく
const insetOf = (side: number, { size, body }: Grip): number =>
  Math.max(0, Math.min(size / 2, (side - body) / 2))

// 枠の線の上に置いたつまみを、小さく見えている要素では外側へずらす幅
const shiftOf = (side: number): number => HANDLE_SIZE / 2 - insetOf(side, MOUSE_GRIP)

// つまみを描く位置（枠の中心からの、傾きに沿った位置。画面上の px）
export const placeHandle = (
  { x, y, offsetX, offsetY }: fabric.Control,
  width: number,
  height: number
): Point2D => ({
  x: x * width + offsetX + Math.sign(x) * shiftOf(width),
  y: y * height + offsetY + Math.sign(y) * shiftOf(height),
})

// 線の端のつまみを描く位置（画面上の座標）
export const placeLineHandle = (obj: fabric.Object, control: fabric.Control): Point2D => {
  const frame = getHandleFrame(obj)
  const zoom = obj.canvas?.getZoom() ?? 1
  const { x } = placeHandle(control, frame.width * zoom, 0)
  const point = fromOutlineSpace(frame, { x: x / zoom, y: 0 })
  return obj.canvas ? toScreen(obj.canvas, point) : point
}

// 小さく見えている要素では、辺のつまみを出さない
export const isRoomy = (obj: fabric.Object, control: fabric.Control): boolean => {
  const { x, y } = control
  const isSide = (x === 0) !== (y === 0) && !isDetached(control)
  if (!isSide || isLinearObject(obj)) return true
  const zoom = obj.canvas?.getZoom() ?? 1
  const [width, height] = [obj.getScaledWidth() * zoom, obj.getScaledHeight() * zoom]
  const [side, thickness] = x === 0 ? [width, height] : [height, width]
  return side >= MIN_SIDE_PX && thickness >= MIN_THICKNESS_PX
}

// 1つの向きについて、つまみの範囲に入っているか、枠の内側か、内側へ入りすぎているか
const measureAxis = (direction: number, position: number, side: number, grip: Grip) => {
  if (direction === 0) {
    return { isNear: Math.abs(position) <= grip.size / 2, isInside: true, isDeep: false }
  }
  // 枠の線からの距離。外側が正になる
  const out = position * Math.sign(direction) - side / 2
  const inset = insetOf(side, grip)
  return {
    isNear: out >= shiftOf(side) - grip.size / 2 && out <= grip.size - inset,
    isInside: out < 0,
    isDeep: out < -inset,
  }
}

// 押した位置にあるつまみ。pointer は画面（canvas 要素）上の位置
export const findHandle = (
  obj: fabric.Object,
  pointer: Point2D,
  isTouch: boolean
): string | null => {
  const canvas = obj.canvas as fabric.Canvas
  const grip = isTouch ? TOUCH_GRIP : MOUSE_GRIP
  const zoom = canvas.getZoom()
  const point = toScene(canvas, pointer)
  const frame = getHandleFrame(obj)
  const [width, height] = [frame.width * zoom, frame.height * zoom]
  const local = toOutlineSpace(frame, point)
  const p = { x: local.x * zoom, y: local.y * zoom }
  const selected = canvas.getActiveObjects()
  // フレームは名前を押して動かすため、名前の上では、見えているつまみの中だけをつまみとみなす
  const isOnName = selected.some((other) => isFrame(other) && isOnTitle(canvas, other, pointer))
  const reach = (isOnName ? HANDLE_SIZE : grip.size) / 2

  const isOnFrame = (control: fabric.Control): boolean => {
    const x = measureAxis(control.x, p.x, width, grip)
    const y = measureAxis(control.y, p.y, height, grip)
    const isOnBody = x.isInside && y.isInside && (x.isDeep || y.isDeep)
    return x.isNear && y.isNear && !isOnBody
  }
  const hits = Object.entries(obj.controls ?? {}).flatMap(([key, control]) => {
    if (!obj.isControlVisible(key)) return []
    const at = placeHandle(control, width, height)
    const [dx, dy] = [p.x - at.x, p.y - at.y]
    const isAround = Math.max(Math.abs(dx), Math.abs(dy)) <= reach
    const isHit = isDetached(control) ? isAround : isOnFrame(control)
    return isHit ? [{ key, isAround, distance: Math.hypot(dx, dy) }] : []
  })
  const [nearest] = hits.sort((a, b) => a.distance - b.distance)
  if (!nearest) return null
  if (nearest.isAround) return nearest.key
  // 外側へ広げた所に別の要素が見えているときは、そちらを押したとみなす
  const isOther = (other: fabric.Object) => !selected.includes(other)
  return isOnName || objectAt(canvas, point, isOther) ? null : nearest.key
}

// つまみで動かす、角・辺・線の端の位置（ボードの座標）。描く位置は、外側へずらしていることがある
export const getHandleAnchor = (obj: fabric.Object, key: string): Point2D | null => {
  const control = obj.controls?.[key]
  if (!control || isDetached(control)) return null
  const frame = getHandleFrame(obj)
  return fromOutlineSpace(frame, { x: control.x * frame.width, y: control.y * frame.height })
}
