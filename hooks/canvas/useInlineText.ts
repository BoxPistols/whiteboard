import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { isInFloating } from '@/lib/dom/floating'
import { isActivatableTarget, isTypingTarget } from '@/lib/dom/focus'
import { isImeKey } from '@/lib/dom/ime'
import { isModalOpen } from '@/lib/editor/modals'
import { openAt } from '@/lib/editor/openTarget'
import { writeNextSticky } from '@/lib/editor/stickyNeighbor'
import { isSticky } from '@/lib/label/shapeLabel'
import { useCanvasStore } from '@/lib/store'
import { getEditingOwner } from '@/lib/text/editingOwner'
import { getTextSession } from '@/lib/text/inlineEditor'
import { recordStyleStep, trackInputHistory } from '@/lib/text/inputHistory'
import { fitTypedText } from '@/lib/text/textObject'
import { isTextObject } from '@/lib/text/textTypes'
import { getActiveEditor, stopTextEditing } from '@/lib/text/writing'

interface MoveListener {
  mouseMoveHandler: (e: fabric.IEvent) => void
}

interface FrameRenderer {
  _renderControls: (ctx: CanvasRenderingContext2D, style: { hasControls: boolean }) => void
}

// 文字をその場で書くための操作。ダブルクリックで書き始め、⌘Enter で終える。
// 付箋では Tab と ⌘Enter で、隣に次の付箋を続けて書ける
export const useInlineText = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    // ダブルクリックの1回目より前から、文字を入力していたか（外を押したのなら、もう確定している）
    let wasEditing = false

    const handleDownBefore = (event: CanvasEvent) => {
      if ((event.e as MouseEvent).detail > 1) return
      wasEditing = !!getActiveEditor(canvas)
    }

    const handleDoubleClick = (event: CanvasEvent) => {
      if (useCanvasStore.getState().selectedTool !== 'select') return
      // 入力中のダブルクリックは、単語の選択として扱う。
      // 書き始めたばかりの文字のすぐそばを続けて押したときは、そのまま書き続ける
      if (wasEditing || (!event.target && getActiveEditor(canvas))) return
      const target =
        event.target?.type === 'activeSelection' ? canvas.findTarget(event.e, true) : event.target
      openAt(canvas, target, canvas.getPointer(event.e))
      // fabric がこの後に単語を選択し直すため、最後に全体を選択する
      queueMicrotask(() => {
        getActiveEditor(canvas)?.selectAll()
        canvas.requestRenderAll()
      })
    }

    const handleTextChanged = ({ target }: CanvasEvent) => {
      if (!target || getEditingOwner(target)) return
      fitTypedText(target)
      canvas.requestRenderAll()
    }

    // 何も書かずに終えた文字は、ボードに残さない。
    // fabric が続けて出すイベントは、ボードにあることを前提にしているため、その前に取り除く
    const handleEditingEntered = ({ target }: CanvasEvent) => {
      if (!isTextObject(target)) return
      trackInputHistory(canvas, target)
      if (getEditingOwner(target)) return
      const handleExit = () => {
        target.off('editing:exited', handleExit)
        if (target.text?.trim()) return
        canvas.off('mouse:move', (target as unknown as MoveListener).mouseMoveHandler)
        const { layers, removeLayers } = useCanvasStore.getState()
        const layer = layers.find((l) => l.objectId === target.data?.id)
        if (layer) removeLayers([layer.id])
        else canvas.remove(target)
      }
      target.on('editing:exited', handleExit)
    }

    // 図形の中の文字を書いている間も、どの図形かが分かるように枠を出す
    const handleAfterRender = (event: CanvasEvent) => {
      const session = getTextSession(canvas)
      if (!session || !isScreenRender(canvas, event)) return
      const ctx = canvas.getContext()
      ctx.save()
      ;(session.owner as unknown as FrameRenderer)._renderControls(ctx, { hasControls: false })
      ctx.restore()
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isImeKey(e) || isModalOpen() || (e.key !== 'Enter' && e.key !== 'Tab')) return
      const editor = getActiveEditor(canvas)
      const isCommit = e.key === 'Enter' && (e.metaKey || e.ctrlKey)
      if (!editor || (e.key === 'Enter' && !isCommit)) return
      // パネルの欄やボタン、メニューを使っている間は、次の欄へ移るなど、そこでの働きに任せる
      const isElsewhere =
        isTypingTarget(e.target) ||
        isInFloating(e.target) ||
        (!isCommit && isActivatableTarget(e.target))
      if (isElsewhere && e.target !== editor.hiddenTextarea) return
      e.preventDefault()
      e.stopPropagation()
      const owner = getEditingOwner(editor)
      const isOpenSticky = isSticky(owner) && !!editor.text?.trim()
      stopTextEditing(canvas)
      if (!owner || !isOpenSticky) return
      writeNextSticky(canvas, owner, isCommit ? 'down' : e.shiftKey ? 'left' : 'right')
    }

    const unlisten = listen(canvas, {
      'mouse:down:before': handleDownBefore,
      'mouse:dblclick': handleDoubleClick,
      'text:changed': handleTextChanged,
      'text:editing:entered': handleEditingEntered,
      'object:modified': () => recordStyleStep(canvas),
      'after:render': handleAfterRender,
    })
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      unlisten()
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [canvas])
}
