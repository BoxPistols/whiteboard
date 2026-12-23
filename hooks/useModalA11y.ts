import { useEffect, useRef, type RefObject } from 'react'
import { isInNestedFloating } from '@/lib/dom/floating'
import { isTypingTarget } from '@/lib/dom/focus'

const FOCUSABLE = 'a[href], button, textarea, input, select, [tabindex]'

const getFocusables = (panel: HTMLElement): HTMLElement[] =>
  [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.offsetParent !== null
  )

// 画面を覆う表示のキー操作。開いたら中へ移り、Tab では中だけを回り、Esc で閉じて元の場所へ戻る。
// panelRef には、role="dialog" と tabIndex={-1} を付けた要素を渡す
export const useModalA11y = (onClose: () => void, panelRef: RefObject<HTMLElement | null>) => {
  // 入力を Enter で終えた欄からは、フォーカスが外れる。次の Tab を続きから始めるための控え
  const lastRef = useRef<Element | null>(null)

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const opener = document.activeElement as HTMLElement | null
    ;(getFocusables(panel)[0] ?? panel).focus()
    return () => opener?.focus?.()
  }, [panelRef])

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return

    const handleTab = (e: KeyboardEvent, origin: Element | null) => {
      const items = getFocusables(panel)
      const direction = e.shiftKey
        ? Node.DOCUMENT_POSITION_PRECEDING
        : Node.DOCUMENT_POSITION_FOLLOWING
      const rest = panel.contains(origin)
        ? items.filter((el) => (origin?.compareDocumentPosition(el) ?? 0) & direction)
        : []
      const next = e.shiftKey ? rest.at(-1) : rest[0]
      // 途中なら、ブラウザの動きに任せる
      if (next && document.activeElement === origin) return
      e.preventDefault()
      ;(next ?? (e.shiftKey ? items.at(-1) : items[0]) ?? panel).focus()
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const { activeElement, body } = document
      const last = lastRef.current
      const origin = activeElement === body && last?.isConnected ? last : activeElement
      // 中から開いた小窓は body の直下に出る。その中のキー操作は、小窓に任せる
      if (isInNestedFloating(panel, origin)) return
      if (e.key === 'Tab') handleTab(e, origin)
      if (e.key !== 'Escape' || e.isComposing) return
      // 文字の入力をやめるための Esc では、画面まで閉じない
      if (isTypingTarget(e.target) && !(e.target instanceof HTMLSelectElement)) return
      e.preventDefault()
      onClose()
    }
    const handleFocus = (e: FocusEvent) => {
      lastRef.current = e.target as Element
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('focusin', handleFocus)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('focusin', handleFocus)
    }
  }, [onClose, panelRef])
}
