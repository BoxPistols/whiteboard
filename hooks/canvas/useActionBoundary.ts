import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { isPointerActionActive } from '@/lib/canvas/pointerAction'
import { useCanvasStore } from '@/lib/store'
import { getActiveEditor } from '@/lib/text/writing'

// ポインターを押すたびに、それまでの変更を1回分の取り消しとして区切る
export const useActionBoundary = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    // 文字を書いている間は、書式を変えても書き続けられるように区切らない
    const handlePointerDown = () => {
      if (getActiveEditor(canvas) || isPointerActionActive(canvas)) return
      useCanvasStore.getState().flushHistory()
    }
    // 書いている文字の外を押したら、確定して持ち主の要素を選んでから、次の操作に移る
    const handleDownBefore = (event: CanvasEvent) => {
      const editor = getActiveEditor(canvas)
      if (editor && event.target !== editor) useCanvasStore.getState().commitEdits()
    }
    const unlisten = listen(canvas, { 'mouse:down:before': handleDownBefore })
    window.addEventListener('pointerdown', handlePointerDown, true)
    return () => {
      unlisten()
      window.removeEventListener('pointerdown', handlePointerDown, true)
    }
  }, [canvas])
}
