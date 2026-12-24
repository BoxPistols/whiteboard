'use client'

import { useCallback, useState, type ComponentProps, type ReactNode } from 'react'
import type { Placement } from '@/lib/dom/placement'
import IconButton from './IconButton'
import Menu, { type MenuItem } from './Menu'
import type { TipAlign, TipSide } from './tip'

interface MenuButtonProps extends Partial<Placement> {
  label: string
  value?: string
  // 開くたびに、その時点の項目を作る
  getGroups: () => MenuItem[][]
  note?: string
  onSelect: (id: string) => void
  size?: 'sm' | 'md' | 'lg'
  color?: ComponentProps<typeof IconButton>['color']
  tipSide?: TipSide
  tipAlign?: TipAlign
  className?: string
  children: ReactNode
}

// 押すとメニューが開くボタン
export default function MenuButton({
  label,
  getGroups,
  note,
  onSelect,
  side,
  align,
  children,
  ...button
}: MenuButtonProps) {
  const [opener, setOpener] = useState<HTMLElement | null>(null)
  const close = useCallback(() => setOpener(null), [])
  return (
    <>
      <IconButton
        label={label}
        aria-haspopup="menu"
        aria-expanded={!!opener}
        hasTip={!opener}
        onClick={(e) => {
          e.stopPropagation()
          setOpener(opener ? null : e.currentTarget)
        }}
        {...button}
      >
        {children}
      </IconButton>
      {opener && (
        <Menu
          label={label}
          at={opener}
          side={side}
          align={align}
          groups={getGroups()}
          note={note}
          onSelect={onSelect}
          onClose={close}
        />
      )}
    </>
  )
}
