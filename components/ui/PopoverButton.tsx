'use client'

import { useCallback, useState, type ReactNode } from 'react'
import type { Placement } from '@/lib/dom/placement'
import IconButton from './IconButton'
import Popover from './Popover'
import type { TipAlign, TipSide } from './tip'

interface PopoverButtonProps extends Partial<Placement> {
  label: string
  value?: string
  // ボタンの中身
  face: ReactNode
  size?: 'sm' | 'md' | 'lg'
  tipSide?: TipSide
  tipAlign?: TipAlign
  hasTip?: boolean
  isActive?: boolean
  isDisabled?: boolean
  className?: string
  popoverClassName?: string
  // 小窓の中身。操作のあとに閉じるときは close を呼ぶ
  children: ReactNode | ((close: () => void) => ReactNode)
}

// 押すと小窓が開くボタン
export default function PopoverButton({
  label,
  face,
  side,
  align,
  gap,
  hasTip = true,
  isDisabled,
  popoverClassName,
  children,
  ...button
}: PopoverButtonProps) {
  const [opener, setOpener] = useState<HTMLElement | null>(null)
  const close = useCallback(() => setOpener(null), [])
  return (
    <>
      <IconButton
        label={label}
        aria-haspopup="dialog"
        aria-expanded={!!opener}
        hasTip={hasTip && !opener}
        disabled={isDisabled}
        onClick={(e) => setOpener(opener ? null : e.currentTarget)}
        {...button}
      >
        {face}
      </IconButton>
      {opener && (
        <Popover
          label={label}
          anchor={opener}
          side={side}
          align={align}
          gap={gap}
          onClose={close}
          className={popoverClassName}
        >
          {typeof children === 'function' ? children(close) : children}
        </Popover>
      )}
    </>
  )
}
