import { useEffect } from 'react'
import { isPointerActionActive, isPointerHeld } from '@/lib/canvas/pointerAction'
import { runCommand } from '@/lib/commands/commands'
import { isActivatableTarget, isTypingTarget } from '@/lib/dom/focus'
import { isModalOpen } from '@/lib/editor/modals'
import { findShortcutAction } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'

// ブラウザの copy・cut・paste イベントで処理するため、キーの段階では何もしない
const CLIPBOARD_ACTIONS = new Set(['copy', 'cut', 'paste'])
// ボタンなどにフォーカスがあるときは、その部品の操作に使うキー
const CONTROL_KEYS = new Set(['Enter', ' ', 'Tab'])
const FUNCTION_KEY = /^F\d+$/
// 押し続けたときに、繰り返してよい操作
const REPEATABLE = /^(nudge:|undo$|redo$|zoomIn$|zoomOut$|selectNext$|selectPrevious$)/

// キー操作を、対応する操作へつなぐ
export const useKeyboardShortcuts = () => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || isModalOpen() || isTypingTarget(e.target)) return
      if (CONTROL_KEYS.has(e.key) && isActivatableTarget(e.target)) return
      const { fabricCanvas: canvas, shortcuts } = useCanvasStore.getState()
      const isHeld = !!canvas && isPointerHeld(canvas)
      // 引いている・描いている途中は、Shift や Alt を押さえたままの Esc でもやめられるようにする
      const isBusy = isHeld || (!!canvas && isPointerActionActive(canvas))
      const action = isBusy && e.key === 'Escape' ? 'deselect' : findShortcutAction(e, shortcuts)
      if (!action || (!isHeld && CLIPBOARD_ACTIONS.has(action))) return
      if (e.repeat && !REPEATABLE.test(action)) {
        e.preventDefault()
        return
      }
      // ⌘D（ブックマーク）や F5 のようにブラウザにも働きのあるキーは、操作できないときも渡さない
      const hasRun = runCommand(action)
      const isBrowserKey = isHeld || e.metaKey || e.ctrlKey || FUNCTION_KEY.test(e.key)
      if (hasRun || isBrowserKey) e.preventDefault()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
