import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { panBy, zoomAt, zoomFromWheel } from '@/lib/canvas/viewport'
import { isActivatableTarget, isTypingTarget } from '@/lib/dom/focus'
import type { Point2D } from '@/lib/geometry/linear'
import { isModalOpen } from '@/lib/editor/modals'
import { useCanvasStore } from '@/lib/store'
import { getActiveEditor } from '@/lib/text/writing'

const LEFT_BUTTON = 0
const MIDDLE_BUTTON = 1
// ホイールの1目盛りを行・ページ単位で返すブラウザ（Firefox など）向けの換算値
const WHEEL_UNITS: Record<number, number> = { 1: 16, 2: 400 }

const pointOf = (e: MouseEvent): Point2D => ({ x: e.clientX, y: e.clientY })

// 画面の移動と拡大。ホイール・ピンチのほか、Space・手のひらツール・中ボタンでのドラッグを扱う。
// ドラッグは fabric より先に受け取って止めるため、要素の選択や描画には影響しない
export const useViewportControls = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { wrapperEl, upperCanvasEl } = internalsOf(canvas)
    let last: Point2D | null = null
    let isSpaceDown = false

    const isHandActive = () => isSpaceDown || useCanvasStore.getState().selectedTool === 'hand'
    const updateCursor = () => {
      if (last) upperCanvasEl.style.cursor = 'grabbing'
      else upperCanvasEl.style.cursor = isHandActive() ? 'grab' : (canvas.defaultCursor ?? '')
    }

    const stopPan = () => {
      if (!last) return
      last = null
      window.removeEventListener('mousemove', handlePanMove, true)
      window.removeEventListener('mouseup', handlePanEnd, true)
      updateCursor()
    }
    const handlePanMove = (e: MouseEvent) => {
      e.stopPropagation()
      // ウィンドウの外でボタンを離していたら、そこで終える
      if (!last || e.buttons === 0) {
        stopPan()
        return
      }
      const point = pointOf(e)
      panBy(canvas, point.x - last.x, point.y - last.y)
      last = point
    }
    const handlePanEnd = (e: MouseEvent) => {
      e.stopPropagation()
      stopPan()
    }
    const handleMouseDown = (e: MouseEvent) => {
      const isMiddle = e.button === MIDDLE_BUTTON
      if (!isMiddle && !(e.button === LEFT_BUTTON && isHandActive())) return
      // 中ボタンの自動スクロールを止める
      if (isMiddle) e.preventDefault()
      e.stopPropagation()
      last = pointOf(e)
      window.addEventListener('mousemove', handlePanMove, true)
      window.addEventListener('mouseup', handlePanEnd, true)
      updateCursor()
    }
    // 手のひらの間は、下にある要素のホバー表示（カーソルの変化）を出さない
    const handleHover = (e: MouseEvent) => {
      if (isHandActive() && e.buttons === 0) e.stopPropagation()
    }

    const handleWheel = (event: CanvasEvent) => {
      const e = event.e as WheelEvent
      e.preventDefault()
      const unit = WHEEL_UNITS[e.deltaMode] ?? 1
      const dx = e.deltaX * unit
      const dy = e.deltaY * unit
      if (e.ctrlKey || e.metaKey) {
        const rect = upperCanvasEl.getBoundingClientRect()
        const at = { x: e.clientX - rect.left, y: e.clientY - rect.top }
        const percent = zoomAt(canvas, at, zoomFromWheel(canvas.getZoom() * 100, dy))
        useCanvasStore.getState().setZoomValue(Math.round(percent))
      } else {
        const isSideways = e.shiftKey && dx === 0
        panBy(canvas, isSideways ? -dy : -dx, isSideways ? 0 : -dy)
      }
      canvas.requestRenderAll()
    }

    const releaseSpace = () => {
      if (!isSpaceDown) return
      isSpaceDown = false
      stopPan()
      updateCursor()
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.isComposing || isModalOpen()) return
      if (isTypingTarget(e.target) || isActivatableTarget(e.target)) return
      // 書いている途中の空白は、文字として入れる
      if (getActiveEditor(canvas)) return
      e.preventDefault()
      if (isSpaceDown) return
      isSpaceDown = true
      updateCursor()
    }
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') releaseSpace()
    }
    const handleBlur = () => {
      releaseSpace()
      stopPan()
    }

    const unlisten = listen(canvas, { 'mouse:wheel': handleWheel })
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      if (state.selectedTool !== previous.selectedTool) updateCursor()
    })
    wrapperEl.addEventListener('mousedown', handleMouseDown, true)
    wrapperEl.addEventListener('mousemove', handleHover, true)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      stopPan()
      unlisten()
      unsubscribe()
      wrapperEl.removeEventListener('mousedown', handleMouseDown, true)
      wrapperEl.removeEventListener('mousemove', handleHover, true)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [canvas])
}
