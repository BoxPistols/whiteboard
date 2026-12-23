import { fabric } from 'fabric'
import { getDragSlop } from '../dom/pointer'
import { getHandleAnchor } from '../editor/handles'
import type { Point2D } from '../geometry/linear'
import type { ActiveTransform, CanvasInternals } from './internals'

const NO_OFFSET: Point2D = { x: 0, y: 0 }
const canvasProto = fabric.Canvas.prototype as unknown as CanvasInternals
const { _performTransformAction: perform } = canvasProto

// 動かし始めた操作と、押した位置からつかんだ角・辺・端までのずれ
const started = new WeakMap<ActiveTransform, Point2D>()

const getGrabOffset = ({ target, action, corner, ex, ey }: ActiveTransform): Point2D => {
  const anchor = action === 'drag' || !corner ? null : getHandleAnchor(target, corner)
  return anchor ? { x: ex - anchor.x, y: ey - anchor.y } : NO_OFFSET
}

// 要素やつまみをつかんでから、少し動かすまでは揺れとみなして何もしない。
// 一度越えたら、元の位置の近くへ戻しても動かし続ける。
// つまみは、つかんだ所とのずれを保って動かし、つかんだ瞬間に大きさが変わらないようにする
export const installDragStart = (): void => {
  canvasProto._performTransformAction = function (
    this: fabric.Canvas & CanvasInternals,
    e,
    transform,
    pointer
  ) {
    const { ex, ey } = transform
    const moved = Math.hypot(pointer.x - ex, pointer.y - ey) * this.getZoom()
    if (!started.has(transform) && moved <= getDragSlop()) return
    const offset = started.get(transform) ?? getGrabOffset(transform)
    started.set(transform, offset)
    perform.call(this, e, transform, { x: pointer.x - offset.x, y: pointer.y - offset.y })
  }
}
