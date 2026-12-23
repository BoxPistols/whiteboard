'use client'

import { SlidersIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { togglePanel } from '@/lib/editor/panels'
import { useCanvasStore } from '@/lib/store'
import HistoryButtons from './HistoryButtons'

interface TopRightBarProps {
  isWide: boolean
}

// 画面の右上。広い画面では右のパネルの開閉（開くと、その見出しの右端に重なる）、
// 狭い画面では取り消しとやり直し
export default function TopRightBar({ isWide }: TopRightBarProps) {
  const isOpen = useCanvasStore((s) => s.showRightPanel)
  const isHeading = isWide && isOpen
  return (
    <div
      data-overlay="top"
      className={`absolute right-2 z-30 rounded-lg p-1 ${isHeading ? 'top-1' : `top-2 ${FLOATING_CLASS}`}`}
    >
      {isWide ? (
        <IconButton
          label={PANEL_LABELS.properties}
          isActive={isOpen}
          tipSide="bottom"
          tipAlign="end"
          onClick={() => togglePanel('right')}
        >
          <SlidersIcon />
        </IconButton>
      ) : (
        <HistoryButtons />
      )}
    </div>
  )
}
