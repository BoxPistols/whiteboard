import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { isTypingTarget } from '@/lib/dom/focus'
import { isModalOpen } from '@/lib/editor/modals'
import type { ClipboardData as BoardClipboard } from '@/lib/editor/objectGraph'
import { getLastPointer, recordPointer } from '@/lib/editor/pointerPosition'
import { pasteContent, writeTransfer } from '@/lib/editor/systemClipboard'
import { useCanvasStore } from '@/lib/store'

// 画面の文字を選んでいるときや入力中は、ブラウザ本来のコピー・貼り付けに任せる
const isNativeTarget = (e: Event): boolean =>
  isModalOpen() || isTypingTarget(e.target) || isTypingTarget(document.activeElement)

const hasSelectedText = (): boolean => document.getSelection()?.isCollapsed === false

const write = (e: ClipboardEvent, data: BoardClipboard | null): void => {
  if (!data || !e.clipboardData) return
  e.preventDefault()
  writeTransfer(e.clipboardData, data)
}

// ⌘C・⌘X・⌘V を扱う。要素のほか、ほかのアプリでコピーした画像や文章も貼り付けられる
export const useClipboardEvents = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleCopy = (e: ClipboardEvent) => {
      if (isNativeTarget(e) || hasSelectedText()) return
      write(e, useCanvasStore.getState().copySelection())
    }
    const handleCut = (e: ClipboardEvent) => {
      if (isNativeTarget(e) || hasSelectedText()) return
      write(e, useCanvasStore.getState().cutSelection())
    }
    const handlePaste = (e: ClipboardEvent) => {
      if (isNativeTarget(e) || !e.clipboardData) return
      const content = {
        html: e.clipboardData.getData('text/html'),
        text: e.clipboardData.getData('text/plain'),
        files: [...e.clipboardData.files],
      }
      if (pasteContent(canvas, content, getLastPointer(canvas))) e.preventDefault()
    }

    const track = (event: CanvasEvent) => {
      if (event.e) recordPointer(canvas, canvas.getPointer(event.e))
    }
    const unlisten = listen(canvas, { 'mouse:move': track, 'mouse:down': track })
    document.addEventListener('copy', handleCopy)
    document.addEventListener('cut', handleCut)
    document.addEventListener('paste', handlePaste)
    return () => {
      unlisten()
      document.removeEventListener('copy', handleCopy)
      document.removeEventListener('cut', handleCut)
      document.removeEventListener('paste', handlePaste)
    }
  }, [canvas])
}
