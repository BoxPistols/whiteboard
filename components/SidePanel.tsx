'use client'

import type { ReactNode } from 'react'
import { useRevealOnOpen } from '@/hooks/useRevealOnOpen'
import type { PanelSide } from '@/lib/editor/panels'
import { PANEL_LABELS } from '@/lib/editor/labels'

interface SidePanelProps {
  side: PanelSide
  label: string
  width: number
  onResize: (width: number) => void
  children: ReactNode
}

// ボードの左右に並べるパネル。境目をつまむと幅が変わる
export default function SidePanel({ side, label, width, onResize, children }: SidePanelProps) {
  const isLeft = side === 'left'
  useRevealOnOpen(side)

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    onResize(isLeft ? e.clientX : window.innerWidth - e.clientX)
  }

  return (
    <aside
      aria-label={label}
      style={{ width }}
      className={`relative z-20 flex-shrink-0 touch-pan-y border-line bg-panel ${
        isLeft ? 'border-r pt-12 touch:pt-[60px]' : 'border-l'
      }`}
    >
      {children}
      <div
        title={PANEL_LABELS.resize}
        onPointerDown={(e) => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={handleMove}
        className={`absolute top-0 z-10 h-full w-2 cursor-col-resize touch-none hover:bg-accent/30 active:bg-accent/50 ${
          isLeft ? '-right-1' : '-left-1'
        }`}
      />
    </aside>
  )
}
