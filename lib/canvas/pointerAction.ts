import type { fabric } from 'fabric'
import { getModifierKeys, getPointerPosition, isPointerPressed } from '../dom/pointer'
import type { Point2D } from '../geometry/linear'
import { internalsOf } from './internals'

// ドラッグ・描画・範囲選択を途中でやめたことを知らせるイベント。
// 描きかけの図形など、操作ごとの後始末は受け取った側で行う
export const ACTION_CANCEL_EVENT = 'action:cancel'

const cancelled = new WeakSet<fabric.Canvas>()
// 図形を描いている間など、fabric の外で進めている操作
const custom = new WeakSet<fabric.Canvas>()

export const setCustomAction = (canvas: fabric.Canvas, isActive: boolean): void => {
  if (isActive) custom.add(canvas)
  else custom.delete(canvas)
}

// 中止した後、ボタンや指を離したときの mouse:up を、クリックとして扱わないための印
export const isActionCancelled = (canvas: fabric.Canvas): boolean => cancelled.has(canvas)

export const startPointerAction = (canvas: fabric.Canvas): void => {
  cancelled.delete(canvas)
}

// 範囲選択を、指定した位置（ボードの座標）から始める。続きのドラッグは fabric が受け取る
export const startMarquee = (canvas: fabric.Canvas, { x, y }: Point2D): void => {
  startPointerAction(canvas)
  internalsOf(canvas)._groupSelector = { ex: x, ey: y, left: 0, top: 0 }
}

// ドラッグ・描画・範囲選択の途中か
export const isPointerActionActive = (canvas: fabric.Canvas): boolean => {
  const { _currentTransform, _groupSelector, _isCurrentlyDrawing } = internalsOf(canvas)
  return (
    custom.has(canvas) ||
    !!_currentTransform?.actionPerformed ||
    !!_groupSelector ||
    !!_isCurrentlyDrawing
  )
}

// ボタンや指を押したまま、要素をつかむ・描く・囲む操作をしているか（まだ動かしていないときも含む）。
// 1回ずつ押して引く線の、終点を待っている間は含めない
export const isPointerHeld = (canvas: fabric.Canvas): boolean =>
  isPointerPressed() && (!!internalsOf(canvas)._currentTransform || isPointerActionActive(canvas))

// 引いている・描いている途中なら、最後のポインターの位置で計算し直す。
// ポインターは止まっていても、押しているキーや、画面に見えている範囲が変わったときに使う
export const refreshPointerAction = (canvas: fabric.Canvas): void => {
  if (!isPointerActionActive(canvas)) return
  const { x, y } = getPointerPosition()
  const move = new MouseEvent('mousemove', { clientX: x, clientY: y, ...getModifierKeys() })
  internalsOf(canvas).__onMouseMove(move)
}

export const cancelPointerAction = (canvas: fabric.Canvas): void => {
  const internals = internalsOf(canvas)
  cancelled.add(canvas)
  canvas.fire(ACTION_CANCEL_EVENT)
  custom.delete(canvas)
  internals._currentTransform = null
  internals._groupSelector = null
  internals._isCurrentlyDrawing = false
  canvas.clearContext(internals.contextTop)
  canvas.requestRenderAll()
}
