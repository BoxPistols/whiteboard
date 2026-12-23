import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { isPointerActionActive } from '@/lib/canvas/pointerAction'
import { useCanvasStore } from '@/lib/store'
import { getEditingOwner } from '@/lib/text/editingOwner'
import { isPressingEditor } from '@/lib/text/inlineEditor'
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
    // 書いている文字の外を押したら、確定して持ち主の要素を選んでから、次の操作に移る。
    // 文字のすぐそばや、道具を固定したままの図形の中では、fabric にも文字を押したものとして扱わせる
    const handleDownBefore = (event: CanvasEvent) => {
      const editor = getActiveEditor(canvas)
      if (!editor || event.target === editor) return
      const isOnOther = !!event.target && event.target !== getEditingOwner(editor)
      if (isOnOther || !isPressingEditor(canvas, event.e)) {
        useCanvasStore.getState().commitEdits()
        return
      }
      internalsOf(canvas)._target = editor
      editor.fire('mousedown:before', event)
    }
    const unlisten = listen(canvas, { 'mouse:down:before': handleDownBefore })
    window.addEventListener('pointerdown', handlePointerDown, true)
    return () => {
      unlisten()
      window.removeEventListener('pointerdown', handlePointerDown, true)
    }
  }, [canvas])
}
