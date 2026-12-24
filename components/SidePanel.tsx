'use client'

import { useRef, type ReactNode } from 'react'
import { usePanelFocus } from '@/hooks/usePanelFocus'
import { useRevealOnOpen } from '@/hooks/useRevealOnOpen'
import type { PanelSide } from '@/lib/editor/panels'
import { panelWidthCss } from '@/lib/editor/panelWidth'
import PanelResizer from './PanelResizer'

interface SidePanelProps {
  side: PanelSide
  label: string
  width: number
  onResize: (width: number) => void
  children: ReactNode
}

// ボードの左右に並べるパネル。境目で幅を変えられる
export default function SidePanel({ side, label, width, onResize, children }: SidePanelProps) {
  const ref = useRef<HTMLElement>(null)
  useRevealOnOpen(side)
  usePanelFocus(ref, side)

  return (
    <aside
      ref={ref}
      aria-label={label}
      style={{ width: panelWidthCss(width) }}
      className={`relative z-20 flex-shrink-0 touch-pan-y border-line bg-panel ${
        side === 'left' ? 'border-r pt-12 touch:pt-[3.75rem]' : 'border-l'
      }`}
    >
      {children}
      <PanelResizer side={side} width={width} onResize={onResize} />
    </aside>
  )
}
