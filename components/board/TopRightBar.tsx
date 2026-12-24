'use client'

import { SlidersIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { togglePanel } from '@/lib/editor/panels'
import { useCanvasStore } from '@/lib/store'
import HistoryButtons from './HistoryButtons'
import ZoomControl from './ZoomControl'

interface TopRightBarProps {
  isWide: boolean
  isRoomy: boolean
}

// 画面の右上。右のパネルの開閉（広い画面で開くと、その見出しの右端に重なる）を置く。
// 下に表示の操作が並ばないときは、倍率と取り消しをここに出す
export default function TopRightBar({ isWide, isRoomy }: TopRightBarProps) {
  const isOpen = useCanvasStore((s) => s.showRightPanel)
  const hasSheet = useCanvasStore((s) => s.showRightPanel || s.showLeftPanel) && !isWide
  const isHeading = isWide && isOpen
  return (
    <div
      data-overlay="top"
      className={`pointer-events-auto ml-auto flex flex-shrink-0 rounded-lg p-1 ${isHeading ? '-mt-1' : FLOATING_CLASS}`}
    >
      {(!isRoomy || hasSheet) && (
        <>
          <ZoomControl isCompact />
          <HistoryButtons />
        </>
      )}
      {isRoomy && (
        <IconButton
          label={PANEL_LABELS.properties}
          isActive={isOpen}
          tipSide="bottom"
          tipAlign="end"
          onClick={() => togglePanel('right')}
        >
          <SlidersIcon />
        </IconButton>
      )}
    </div>
  )
}
