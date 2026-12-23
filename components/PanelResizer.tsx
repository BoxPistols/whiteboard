'use client'

import { keepBoardFocus } from '@/lib/dom/focus'
import { PANEL_LABELS } from '@/lib/editor/labels'
import type { PanelSide } from '@/lib/editor/panels'
import { shownPanelWidth, toPanelWidth } from '@/lib/editor/panelWidth'
import { PANEL_WIDTHS } from '@/lib/slices/panelSlice'

// 矢印キーを1回押したときに変わる幅
const WIDTH_STEP = 16

interface PanelResizerProps {
  side: PanelSide
  width: number
  onResize: (width: number) => void
}

// 左右のパネルとボードの境目。つまんで動かすか、←→ で幅を変える
export default function PanelResizer({ side, width, onResize }: PanelResizerProps) {
  const isLeft = side === 'left'
  const { min, max } = PANEL_WIDTHS[side]

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    onResize(toPanelWidth(isLeft ? e.clientX : window.innerWidth - e.clientX))
  }
  const handleKeyDown = (e: React.KeyboardEvent) => {
    const move = { ArrowLeft: -WIDTH_STEP, ArrowRight: WIDTH_STEP }[e.key]
    if (!move) return
    // 選んでいる要素が動かないようにする
    e.preventDefault()
    onResize(shownPanelWidth(width) + (isLeft ? move : -move))
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={PANEL_LABELS.resize}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      title={PANEL_LABELS.resize}
      tabIndex={0}
      onPointerDown={(e) => {
        keepBoardFocus(e)
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={handleMove}
      onKeyDown={handleKeyDown}
      className={`absolute top-0 z-10 h-full w-2 cursor-col-resize touch-none hover:bg-accent/30 focus-visible:bg-focus focus-visible:outline-none active:bg-accent/50 ${
        isLeft ? '-right-1' : '-left-1'
      }`}
    />
  )
}
