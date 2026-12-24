import { useEffect, useRef, type RefObject } from 'react'
import { isTopFloating } from '@/lib/dom/floating'
import { getFocusables, isTypingTarget } from '@/lib/dom/focus'

// 小窓のキー操作。Esc で閉じる。
// キーで開いたときは中へ移り、Tab で外へ出たら閉じて、元のボタンの続きから移れるようにする
export const usePopoverKeys = (
  ref: RefObject<HTMLElement | null>,
  // 開く元になったボタン
  anchor: HTMLElement | null,
  onClose: () => void
): void => {
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  // キーで開いた小窓の中で、最後にフォーカスがあった部品。マウスで開いたときは無い
  const lastRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const panel = ref.current
    if (!panel || !anchor || document.activeElement !== anchor) return
    const handleFocus = (e: FocusEvent) => {
      lastRef.current = e.target as HTMLElement
    }
    panel.addEventListener('focusin', handleFocus)
    getFocusables(panel)[0]?.focus()
    return () => {
      panel.removeEventListener('focusin', handleFocus)
      lastRef.current = null
      // ほかの所へ移ったフォーカスは奪わない
      const { activeElement, body } = document
      const isLeft = activeElement !== body && !panel.contains(activeElement)
      if (!isLeft) anchor.focus({ preventScroll: true })
    }
  }, [ref, anchor])

  useEffect(() => {
    const handleTab = (e: KeyboardEvent, panel: HTMLElement) => {
      const last = lastRef.current
      if (!anchor || !last?.isConnected) return
      const { activeElement, body } = document
      if (activeElement !== body && !panel.contains(activeElement)) return
      // ボードでは「次の要素を選ぶ」キーになる。小窓の中にいる間は渡さない
      e.stopPropagation()
      // 欄を Enter で終えるとフォーカスが外れるため、続きから移る
      if (activeElement === body) last.focus()
      const items = getFocusables(panel)
      if (document.activeElement !== (e.shiftKey ? items[0] : items.at(-1))) return
      // 小窓は body の末尾に出すため、そのまま進むと画面の外へ出てしまう。
      // 元のボタンへ戻しておくと、Tab ではその次の部品へ進む
      if (e.shiftKey) e.preventDefault()
      anchor.focus({ preventScroll: true })
      closeRef.current()
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      const panel = ref.current
      if (!panel || e.isComposing || !isTopFloating(panel)) return
      if (e.key === 'Tab') handleTab(e, panel)
      if (e.key !== 'Escape') return
      // 小窓の入力欄では、まず入力を取り消す
      if (panel.contains(e.target as Node) && isTypingTarget(e.target)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      closeRef.current()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [ref, anchor])
}
