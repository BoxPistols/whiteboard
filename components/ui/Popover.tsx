'use client'

import { useContext, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDismiss } from '@/hooks/useDismiss'
import { useFloating } from '@/hooks/useFloating'
import { usePopoverKeys } from '@/hooks/usePopoverKeys'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'
import type { Placement } from '@/lib/dom/placement'
import { PopoverScope } from './PopoverScope'
import { FLOATING_CLASS } from './styles'

interface PopoverProps extends Partial<Placement> {
  label: string
  // 開く元になったボタン
  anchor: HTMLElement | null
  onClose: () => void
  className?: string
  children: ReactNode
}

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
  const scope = useContext(PopoverScope)
  const style = useFloating(ref, () => anchor?.getBoundingClientRect() ?? null, {
    side,
    align,
    gap,
    getAvoid: scope?.getAvoid,
    getBounds: scope?.getBounds,
    onPlace: scope?.reveal,
  })
  useDismiss(ref, onClose, anchor)
  usePopoverKeys(ref, anchor, onClose)

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      {...{ [FLOATING_ATTRIBUTE]: '' }}
      data-overlay={scope?.reveal && 'float'}
      style={style}
      className={`fixed z-[60] max-h-[calc(100dvh-16px)] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg p-2 ${FLOATING_CLASS} ${className}`}
    >
      {children}
    </div>,
    document.body
  )
}
