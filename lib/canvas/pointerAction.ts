import type { fabric } from 'fabric'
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
