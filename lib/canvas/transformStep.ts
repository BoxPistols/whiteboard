import { fabric } from 'fabric'
import { getDragSlop } from '../dom/pointer'
import { getHandleAnchor } from '../editor/handles'
import type { Point2D } from '../geometry/linear'
import type { ActiveTransform, CanvasInternals } from './internals'

// 動かし始めたときに控えておくもの
interface Drag {
  // 押した位置から、つかんだ角・辺・線の端までのずれ
  grab: Point2D
  // 始める前の、要素の中心と、反対側の角（か辺）
  center: fabric.Point
  opposite: fabric.Point
  // 直前に計算したときの修飾キー
  keys: string
  nudge: number
}

const CENTER = { originX: 'center', originY: 'center' }
const RESIZE_ACTIONS = new Set(['scale', 'scaleX', 'scaleY', 'resizing'])
// 計算し直させるために位置をずらす幅（ボードの座標）。見た目にも保存する値にも出ない
const NUDGE = 1e-6

const canvasProto = fabric.Canvas.prototype as unknown as CanvasInternals
const { _performTransformAction: perform } = canvasProto

const drags = new WeakMap<ActiveTransform, Drag>()

const keysOf = (e: Event): string => {
  const { shiftKey, altKey, ctrlKey, metaKey } = e as MouseEvent
  return [shiftKey, altKey, ctrlKey, metaKey].join()
}

const startDrag = (transform: ActiveTransform, e: Event): Drag => {
  const { target, action, corner, original, ex, ey } = transform
  const anchor = action === 'drag' || !corner ? null : getHandleAnchor(target, corner)
  const center = target.getCenterPoint()
  return {
    grab: anchor ? { x: ex - anchor.x, y: ey - anchor.y } : { x: 0, y: 0 },
    center,
    opposite: target.translateToOriginPoint(center, original.originX, original.originY),
    keys: keysOf(e),
    nudge: 0,
  }
}

// 変形の間、動かさない点を決める。回すときと、Alt を押しながら大きさを変えるときは中心、
// ほかは反対側の角か辺。途中で切り替えたら、始める前の位置から測り直す
const holdStill = (transform: ActiveTransform, drag: Drag, isAltPressed: boolean): void => {
  const isResizing = RESIZE_ACTIONS.has(transform.action)
  if (!isResizing && transform.action !== 'rotate') return
  const isCentered = !isResizing || isAltPressed
  const { originX, originY } = isCentered ? CENTER : transform.original
  if (transform.originX === originX && transform.originY === originY) return
  Object.assign(transform, { originX, originY })
  transform.target.setPositionByOrigin(isCentered ? drag.center : drag.opposite, originX, originY)
}

// 要素やつまみをつかんでから離すまでの、1回ごとの動きの決まり。
// - 少し動かすまでは揺れとみなして何もしない。一度越えたら、元の位置の近くへ戻しても動かし続ける
// - つまみは、つかんだ所とのずれを保って動かす（つかんだ瞬間に大きさが変わらない）
// - 途中で Shift や Alt を押しても、先に押していたときと同じ結果になる
export const installTransformStep = (): void => {
  canvasProto._performTransformAction = function (
    this: fabric.Canvas & CanvasInternals,
    e,
    transform,
    pointer
  ) {
    const { ex, ey } = transform
    const moved = Math.hypot(pointer.x - ex, pointer.y - ey) * this.getZoom()
    if (!drags.has(transform) && moved <= getDragSlop()) return
    const drag = drags.get(transform) ?? startDrag(transform, e)
    drags.set(transform, drag)
    holdStill(transform, drag, (e as MouseEvent).altKey)
    // fabric は、位置が前と同じなら何もしない。キーが変わったときは、わずかにずらして計算させる
    const keys = keysOf(e)
    if (keys !== drag.keys) Object.assign(drag, { keys, nudge: drag.nudge === 0 ? NUDGE : 0 })
    const { grab, nudge } = drag
    perform.call(this, e, transform, {
      x: pointer.x - grab.x + nudge,
      y: pointer.y - grab.y + nudge,
    })
  }
}
