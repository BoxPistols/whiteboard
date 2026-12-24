import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { isKeyboardOpen } from '@/lib/dom/keyboard'
import { createWritingView } from '@/lib/editor/writingView'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'
import { listenWriting } from '@/lib/text/writing'

// 書き終えて指を離してから、ボードを戻すまでの時間。続けて2回押すとき、2回目の位置がずれないように待つ
const PUT_BACK_DELAY_MS = 350
// これより大きく引いたら、いま見えている所で作業を続けているので、戻さない
const DRAG_PX = 10

// 文字を書いている間、書いている所がいつも見えるようにする。
// 端末のキーボードのために動かしたボードは、書き終えて指を離した後に戻す
export const useWritingView = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const view = createWritingView(canvas)
    const pressed = new Map<number, Point2D>()
    let isWriting = false
    let isStarting = false
    let frame = 0
    let timer = 0

    // 道具の並びが変わり終えてから測る。押している間は、指の下のものが動かないように待つ
    const show = () => {
      frame = 0
      if (!isWriting || pressed.size > 0) return
      if (isStarting) view.showStart()
      else view.showCaret()
      isStarting = false
    }
    const requestShow = () => {
      frame ||= requestAnimationFrame(show)
    }

    const settle = () => {
      timer = 0
      if (!isWriting && pressed.size === 0 && !isKeyboardOpen()) view.putBack()
    }
    const cancelSettle = () => {
      clearTimeout(timer)
      timer = 0
    }
    const settleLater = () => {
      cancelSettle()
      timer = window.setTimeout(settle, PUT_BACK_DELAY_MS)
    }

    const handleWriting = (next: boolean) => {
      isWriting = next
      isStarting = next
      if (!next) return settleLater()
      cancelSettle()
      view.begin()
      requestShow()
    }
    // 端末のキーボードが開いたか、閉じたか
    const handleViewport = () => {
      if (!isWriting) {
        if (!timer) settle()
        return
      }
      isStarting = true
      requestShow()
    }

    const handleDown = (e: PointerEvent) => {
      // 離したことが知らされなかった指を、残さない
      if (e.isPrimary) pressed.clear()
      pressed.set(e.pointerId, { x: e.clientX, y: e.clientY })
      cancelSettle()
    }
    const handleUp = (e: PointerEvent) => {
      const from = pressed.get(e.pointerId)
      if (!from) return
      pressed.delete(e.pointerId)
      if (isWriting) return requestShow()
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG_PX) view.forget()
      settleLater()
    }

    const unlisten = [
      listenWriting(canvas, handleWriting),
      listen(canvas, { 'text:changed': requestShow, 'text:selection:changed': requestShow }),
      useCanvasStore.subscribe((state, before) => {
        const isSamePlace =
          state.currentPageId === before.currentPageId &&
          state.componentEdit === before.componentEdit
        if (!isSamePlace) view.forget()
      }),
    ]
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', handleViewport)
    viewport?.addEventListener('scroll', handleViewport)
    document.addEventListener('pointerdown', handleDown, true)
    document.addEventListener('pointerup', handleUp, true)
    document.addEventListener('pointercancel', handleUp, true)
    return () => {
      cancelAnimationFrame(frame)
      cancelSettle()
      unlisten.forEach((stop) => stop())
      viewport?.removeEventListener('resize', handleViewport)
      viewport?.removeEventListener('scroll', handleViewport)
      document.removeEventListener('pointerdown', handleDown, true)
      document.removeEventListener('pointerup', handleUp, true)
      document.removeEventListener('pointercancel', handleUp, true)
    }
  }, [canvas])
}
