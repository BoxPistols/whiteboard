'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDismiss } from '@/hooks/useDismiss'
import { useFloating } from '@/hooks/useFloating'
import { FLOATING_ATTRIBUTE, isTopFloating } from '@/lib/dom/floating'
import { isTypingTarget } from '@/lib/dom/focus'
import type { Placement } from '@/lib/dom/placement'
import { FLOATING_CLASS } from './styles'

interface PopoverProps extends Partial<Placement> {
  label: string
  // 開く元になったボタン
  anchor: HTMLElement | null
  onClose: () => void
  className?: string
  children: ReactNode
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [tabindex="0"]'

// ボタンのそばに開く小窓。外側を押すか Esc で閉じる。
// 開いている間もボードは操作でき、取り消しなどのキーも効く
export default function Popover({
  label,
  anchor,
  side = 'bottom',
  align = 'center',
  gap,
  onClose,
  className = '',
  children,
}: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const style = useFloating(ref, () => anchor?.getBoundingClientRect() ?? null, {
    side,
    align,
    gap,
  })
  useDismiss(ref, onClose, anchor)

  // キー操作で開いたときは中へ移り、閉じたら元のボタンへ戻る
  useEffect(() => {
    if (!anchor || document.activeElement !== anchor) return
    ref.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    return () => {
      // ほかの所へ移ったフォーカスは奪わない
      if (document.activeElement === document.body) anchor.focus({ preventScroll: true })
    }
  }, [anchor])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || !isTopFloating(ref.current)) return
      // 小窓の入力欄では、まず入力を取り消す
      const isInside = ref.current?.contains(e.target as Node)
      if (isInside && isTypingTarget(e.target)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [onClose])

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      {...{ [FLOATING_ATTRIBUTE]: '' }}
      style={style}
      className={`fixed z-[60] max-h-[calc(100dvh-16px)] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg p-2 ${FLOATING_CLASS} ${className}`}
    >
      {children}
    </div>,
    document.body
  )
}
