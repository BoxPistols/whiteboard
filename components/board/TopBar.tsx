'use client'

import { PanelLeftIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { togglePanel } from '@/lib/editor/panels'
import { useCanvasStore } from '@/lib/store'
import MainMenu from './MainMenu'
import PageSwitcher from './PageSwitcher'

const MARGIN = 8

interface TopBarProps {
  isWide: boolean
}

// 画面の左上に置く、メニュー・ページ・左パネルの開閉。
// 左パネルを開いても場所は変わらず、パネルの見出しになる
export default function TopBar({ isWide }: TopBarProps) {
  const isOpen = useCanvasStore((s) => s.showLeftPanel)
  const width = useCanvasStore((s) => s.leftPanelWidth)
  const isHeading = isWide && isOpen

  return (
    <div
      data-overlay="top"
      className={`absolute left-2 top-2 z-30 flex items-center gap-0.5 rounded-lg p-1 ${isHeading ? '' : FLOATING_CLASS}`}
      style={isHeading ? { width: width - MARGIN * 2 } : undefined}
    >
      <MainMenu />
      <PageSwitcher />
      <IconButton
        label={PANEL_LABELS.leftPanel}
        isActive={isOpen}
        tipSide="bottom"
        onClick={() => togglePanel('left')}
        className={isHeading ? 'ml-auto' : ''}
      >
        <PanelLeftIcon />
      </IconButton>
    </div>
  )
}
