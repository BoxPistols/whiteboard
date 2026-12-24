import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isInFloating } from '@/lib/dom/floating'
import { MODIFIER_KEYS } from '@/lib/dom/keys'
import { TOUCH_QUERY } from '@/lib/dom/platform'
import { isActivatableTarget, isTypingTarget } from '@/lib/dom/focus'
import { isModalOpen } from '@/lib/editor/modals'
import { useCanvasStore } from '@/lib/store'
import { focusEditor, getActiveEditor } from '@/lib/text/writing'

// 押してから、そのためにフォーカスが動くまでの時間の目安
const PRESS_EFFECT_MS = 700

const isTouchDevice = (): boolean => window.matchMedia(TOUCH_QUERY).matches

// 使っている途中の欄・ボタン・メニューか
const isInUse = (focused: Element | null): boolean =>
  isTypingTarget(focused) || isActivatableTarget(focused) || isInFloating(focused)

// 文字を書いている間、打ったキーがいつもその文字へ届くようにする。
// パネルのすき間を押したときや、数値の欄で Enter を押したときは、フォーカスがどこにも無くなる。
// 次のキーで戻すと、日本語の変換の1文字目が落ちるため、外れた時点で戻す
export const useWritingFocus = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let pressedAt = -Infinity
    let isKeyDown = false

    const restore = () => {
      const editor = getActiveEditor(canvas)
      if (editor && !isModalOpen() && !isInUse(document.activeElement)) focusEditor(editor)
    }

    const handleFocusOut = (e: FocusEvent) => {
      const editor = getActiveEditor(canvas)
      // ブラウザのタブを切り替えただけのときは、フォーカスのある所は変わらない
      if (!editor || e.relatedTarget || document.activeElement !== document.body) return
      const isPressed = performance.now() - pressedAt < PRESS_EFFECT_MS
      if (e.target === editor.hiddenTextarea && !isPressed && isTouchDevice()) {
        // 端末のキーボードの「完了」で、キーボードを閉じた
        useCanvasStore.getState().commitEdits()
        return
      }
      // 押しているキーを離すまで待つ（欄を終えるための Enter が、書いている文字の改行にならないように）
      if (!isKeyDown) restore()
    }

    const handlePointer = (e: PointerEvent) => {
      pressedAt = performance.now()
      // フォーカスのあった小窓が閉じたときは、外れたことが知らされない
      if (e.type === 'pointerup') setTimeout(restore)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!MODIFIER_KEYS.has(e.key)) isKeyDown = true
    }
    const handleKeyUp = () => {
      isKeyDown = false
      restore()
    }
    const handleWindowBlur = () => {
      isKeyDown = false
    }

    document.addEventListener('focusout', handleFocusOut)
    document.addEventListener('pointerdown', handlePointer, true)
    document.addEventListener('pointerup', handlePointer, true)
    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('keyup', handleKeyUp, true)
    window.addEventListener('blur', handleWindowBlur)
    return () => {
      document.removeEventListener('focusout', handleFocusOut)
      document.removeEventListener('pointerdown', handlePointer, true)
      document.removeEventListener('pointerup', handlePointer, true)
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('keyup', handleKeyUp, true)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [canvas])
}
