import { useEffect } from 'react'
import { clientPointOf } from '@/lib/dom/pointer'
import type { fabric } from 'fabric'
import { internalsOf } from '@/lib/canvas/internals'
import { sendLongPress } from '@/lib/canvas/longPress'
import { cancelPointerAction, startMarquee } from '@/lib/canvas/pointerAction'
import { panBy, zoomAt } from '@/lib/canvas/viewport'
import { TOUCH_DRAG_SLOP } from '@/lib/dom/pointer'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { openAt } from '@/lib/editor/openTarget'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'
import { getActiveTarget } from '@/lib/text/editingOwner'
import { isPressingEditor } from '@/lib/text/inlineEditor'
import { getActiveEditor, holdCaret } from '@/lib/text/writing'

const LONG_PRESS_MS = 500
const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_SLOP = 24
// 長押しになったことを指に伝える振動（対応している端末だけ）
const HOLD_VIBRATION_MS = 10

// hold は、何もない場所を長押しした状態。outside は、文字を書いている間に、何もない場所へ触れた状態
type Gesture = 'none' | 'touch' | 'outside' | 'pan' | 'pinch' | 'menu' | 'hold' | 'marquee'

const middleOf = (a: Point2D, b: Point2D): Point2D => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point2D, b: Point2D): number => Math.hypot(a.x - b.x, a.y - b.y)

// 指での操作。2本指で移動と拡大、何もない場所の1本指ドラッグで移動、
// 長押しでメニュー、何もない場所の長押しからのドラッグで範囲選択、ダブルタップで中身を開く。
// 1本指のタップとドラッグは fabric に任せる
export const useTouchGestures = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { wrapperEl, upperCanvasEl } = internalsOf(canvas)
    let gesture: Gesture = 'none'
    let start: Point2D = { x: 0, y: 0 }
    let last: Point2D = start
    // 触れた位置（ボードの座標）
    let origin: Point2D = start
    let isMoved = false
    let spread = 0
    let pressTimer: ReturnType<typeof setTimeout> | null = null
    let lastTap: { at: Point2D; time: number } | null = null
    // 触れたときに、もう文字を入力していたか
    let wasEditing = false
    // 触れる前に選んでいた要素
    let selected: fabric.Object[] = []
    let restoreCaret = () => {}

    const stopPress = () => {
      if (pressTimer) clearTimeout(pressTimer)
      pressTimer = null
    }

    const openMenu = () => sendLongPress(upperCanvasEl, start, selected)

    // 要素の上ではメニューを開く。何もない場所では、続けて動かせば範囲選択、離せばメニューにする
    const handlePress = () => {
      pressTimer = null
      if (useCanvasStore.getState().selectedTool !== 'select' || getActiveEditor(canvas)) return
      gesture = internalsOf(canvas)._groupSelector ? 'hold' : 'menu'
      lastTap = null
      cancelPointerAction(canvas)
      if (gesture === 'menu') openMenu()
      else navigator.vibrate?.(HOLD_VIBRATION_MS)
    }

    const startPinch = (touches: TouchList) => {
      const [a, b] = [clientPointOf(touches[0]), clientPointOf(touches[1])]
      cancelPointerAction(canvas)
      // 1本目の指で動いたカーソルを、触れる前の位置へ戻す
      restoreCaret()
      gesture = 'pinch'
      last = middleOf(a, b)
      spread = distance(a, b)
    }

    const isTouchingOutside = (e: TouchEvent): boolean =>
      wasEditing &&
      useCanvasStore.getState().selectedTool === 'select' &&
      !isPressingEditor(canvas, e) &&
      !canvas.findTarget(e, true)

    // 何もない場所を押したときと同じように、書き終えて選択を外す
    const leaveWriting = () => {
      useCanvasStore.getState().commitEdits()
      canvas.discardActiveObject()
      canvas.requestRenderAll()
    }

    const handleStart = (e: TouchEvent) => {
      stopPress()
      if (e.touches.length > 1) {
        // 2本目の指が触れたら、描きかけや移動の途中でも、画面の移動と拡大に切り替える
        e.preventDefault()
        e.stopPropagation()
        startPinch(e.touches)
        return
      }
      start = clientPointOf(e.touches[0])
      last = start
      isMoved = false
      origin = canvas.getPointer(e)
      if (useCanvasStore.getState().selectedTool === 'hand') {
        e.preventDefault()
        e.stopPropagation()
        gesture = 'pan'
        return
      }
      gesture = 'touch'
      wasEditing = !!getActiveEditor(canvas)
      const active = getActiveTarget(canvas)
      selected = active ? selectedObjectsOf(active) : []
      restoreCaret = holdCaret(canvas)
      if (isTouchingOutside(e)) {
        // 続けて2本目の指で拡大するかもしれないため、書き終えるのは、指を動かすか離すまで待つ
        e.preventDefault()
        e.stopPropagation()
        gesture = 'outside'
        return
      }
      pressTimer = setTimeout(handlePress, LONG_PRESS_MS)
    }

    const handlePinch = (e: TouchEvent) => {
      const [a, b] = [clientPointOf(e.touches[0]), clientPointOf(e.touches[1])]
      const middle = middleOf(a, b)
      panBy(canvas, middle.x - last.x, middle.y - last.y)
      const rect = upperCanvasEl.getBoundingClientRect()
      const at = { x: middle.x - rect.left, y: middle.y - rect.top }
      const nextSpread = distance(a, b)
      if (spread > 0) {
        const percent = zoomAt(canvas, at, canvas.getZoom() * 100 * (nextSpread / spread))
        useCanvasStore.getState().setZoomValue(Math.round(percent))
      }
      last = middle
      spread = nextSpread
    }

    const handleMove = (e: TouchEvent) => {
      const point = clientPointOf(e.touches[0])
      isMoved ||= distance(point, start) > TOUCH_DRAG_SLOP
      if (gesture === 'hold' && isMoved) {
        startMarquee(canvas, origin)
        gesture = 'marquee'
      }
      if (gesture === 'marquee') return
      if (gesture === 'outside') {
        e.preventDefault()
        e.stopPropagation()
        if (!isMoved) return
        leaveWriting()
        gesture = 'pan'
        last = start
      }
      if (gesture === 'touch') {
        if (isMoved) stopPress()
        if (!isMoved || !internalsOf(canvas)._groupSelector) {
          last = point
          return
        }
        // 何もない場所をドラッグし始めたら、範囲選択の代わりに画面を動かす
        cancelPointerAction(canvas)
        gesture = 'pan'
        last = start
      }
      e.preventDefault()
      e.stopPropagation()
      if (gesture === 'pinch' && e.touches.length > 1) handlePinch(e)
      else if (gesture === 'pan') {
        panBy(canvas, point.x - last.x, point.y - last.y)
        last = point
      }
      canvas.requestRenderAll()
    }

    // 通知を引き出すなど、端末が指の操作を打ち切ったとき。fabric はこの知らせを受け取らないため、
    // 途中の操作を取り消し、指を離したときの後始末もここで行う
    const stopFabric = (e: TouchEvent) => {
      cancelPointerAction(canvas)
      const internals = internalsOf(canvas)
      if (internals.mainTouchId !== null) internals._onTouchEnd(e)
    }

    // fabric の後始末が済んでから判断する（文字の入力を始めるには、指を離した瞬間に行う必要がある）
    const handleEnd = (e: TouchEvent) => {
      stopPress()
      const isCancelled = e.type === 'touchcancel'
      if (isCancelled && gesture !== 'none') stopFabric(e)
      if (e.touches.length > 0) {
        last = clientPointOf(e.touches[0])
        // ピンチの後に残った1本の指では、続けて画面を動かす
        if (gesture === 'pinch') gesture = 'pan'
        return
      }
      if (gesture === 'outside' && !isCancelled) leaveWriting()
      const isTap = (gesture === 'touch' || gesture === 'outside') && !isMoved && !isCancelled
      if (gesture === 'hold' && !isCancelled) openMenu()
      gesture = 'none'
      // 書いている文字の中のタップは、カーソルを動かすだけ。外を押して書き終えたのなら、1回目のタップに数える
      const isMovingCaret = wasEditing && !!getActiveEditor(canvas)
      if (!isTap || isMovingCaret || useCanvasStore.getState().selectedTool !== 'select') return
      const at = clientPointOf(e.changedTouches[0])
      const time = Date.now()
      const isDouble =
        !!lastTap &&
        time - lastTap.time < DOUBLE_TAP_MS &&
        distance(at, lastTap.at) < DOUBLE_TAP_SLOP
      lastTap = isDouble ? null : { at, time }
      if (!isDouble) return
      const target = canvas.findTarget(e, true) as fabric.Object | undefined
      openAt(canvas, target, canvas.getPointer(e))
    }

    const options = { capture: true, passive: false }
    wrapperEl.addEventListener('touchstart', handleStart, options)
    wrapperEl.addEventListener('touchmove', handleMove, options)
    window.addEventListener('touchend', handleEnd)
    window.addEventListener('touchcancel', handleEnd)
    return () => {
      stopPress()
      wrapperEl.removeEventListener('touchstart', handleStart, options)
      wrapperEl.removeEventListener('touchmove', handleMove, options)
      window.removeEventListener('touchend', handleEnd)
      window.removeEventListener('touchcancel', handleEnd)
    }
  }, [canvas])
}
