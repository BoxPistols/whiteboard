import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isPointerActionActive, isPointerHeld } from '@/lib/canvas/pointerAction'
import { runCommand } from '@/lib/commands/commands'
import { isActivatableTarget, isTypingTarget } from '@/lib/dom/focus'
import { isInPanelByKey } from '@/lib/dom/focusReturn'
import { isImeKey } from '@/lib/dom/ime'
import { isModalOpen } from '@/lib/editor/modals'
import { findShortcutAction } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'
import { focusEditor, getActiveEditor } from '@/lib/text/writing'

// ブラウザの copy・cut・paste イベントで処理するため、キーの段階では何もしない
const CLIPBOARD_ACTIONS = new Set(['copy', 'cut', 'paste'])
// どの欄で打っている間も使う操作。ブラウザの拡大の代わりに、ボードの倍率を変える
const TYPING_ACTIONS = new Set(['zoomIn', 'zoomOut', 'resetZoom'])
// ボードの文字を書いている間に使う操作。どれも、書いている文字を終わらせない
const WRITING_ACTIONS = new Set([...TYPING_ACTIONS, 'undo', 'redo', 'toggleBold'])
// ボタンなどにフォーカスがあるときは、その部品の操作に使うキー
const CONTROL_KEYS = new Set(['Enter', ' ', 'Tab'])
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])
const FUNCTION_KEY = /^F\d+$/
// 押し続けたときに、繰り返してよい操作
const REPEATABLE = /^(nudge:|undo$|redo$|zoomIn$|zoomOut$|selectNext$|selectPrevious$)/

// 見ていないボードの要素が変わらないように、パネルの中をキーで操作している間は使わない操作
const BOARD_ONLY = /^(delete$|nudge:)/
// ブラウザの「戻る」「進む」になるキー（⌘ か Alt と一緒に押したとき）
const HISTORY_KEYS = new Set(['ArrowLeft', 'ArrowRight', '[', ']'])

const isHistoryKey = (e: KeyboardEvent): boolean =>
  (e.metaKey || e.altKey) && HISTORY_KEYS.has(e.key)

const isControlKey = (e: KeyboardEvent): boolean =>
  CONTROL_KEYS.has(e.key) && isActivatableTarget(e.target)

// 打っている間に使ってよい操作。文字の欄を使っていないときは null
const getTypingActions = (
  target: EventTarget | null,
  editor: fabric.IText | null
): Set<string> | null => {
  if (isTypingTarget(target) && target !== editor?.hiddenTextarea) return TYPING_ACTIONS
  return editor ? WRITING_ACTIONS : null
}

// 書いている文字へキーを渡す。文字は入力欄へそのまま入り、矢印や Esc は fabric が処理する
const passToEditor = (editor: fabric.IText, e: KeyboardEvent): void => {
  if (e.repeat || MODIFIER_KEYS.has(e.key) || isControlKey(e)) return
  focusEditor(editor)
  editor.onKeyDown(e)
}

// キー操作を、対応する操作へつなぐ
export const useKeyboardShortcuts = () => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (isModalOpen()) {
        // 画面を覆う表示を閉じるつもりのキーで、ボードごと前のページへ戻らないようにする
        if (isHistoryKey(e) && !isTypingTarget(e.target)) e.preventDefault()
        return
      }
      const { fabricCanvas: canvas, shortcuts } = useCanvasStore.getState()
      const editor = canvas && getActiveEditor(canvas)
      const isPressing = !!canvas && isPointerHeld(canvas)
      const isHeld = e.metaKey || e.ctrlKey
      const typed = isImeKey(e) ? null : findShortcutAction(e, shortcuts)

      const allowed = getTypingActions(e.target, editor)
      if (allowed && !(typed && isHeld && allowed.has(typed))) {
        if (editor && !isTypingTarget(e.target)) passToEditor(editor, e)
        return
      }
      // 引いている・描いている途中は、Shift や Alt を押さえたままの Esc でもやめられるようにする
      const isBusy = isPressing || (!!canvas && isPointerActionActive(canvas))
      const action = isBusy && e.key === 'Escape' ? 'deselect' : typed
      if (!action || (!isPressing && CLIPBOARD_ACTIONS.has(action)) || isControlKey(e)) return
      if (BOARD_ONLY.test(action) && isInPanelByKey(e.target)) return
      if (e.repeat && !REPEATABLE.test(action)) {
        e.preventDefault()
        return
      }
      // ⌘D（ブックマーク）や F5 のようにブラウザにも働きのあるキーは、操作できないときも渡さない
      const hasRun = runCommand(action)
      const isBrowserKey = isPressing || isHeld || FUNCTION_KEY.test(e.key)
      if (hasRun || isBrowserKey) e.preventDefault()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
