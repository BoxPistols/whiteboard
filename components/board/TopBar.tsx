'use client'

import { PanelLeftIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { togglePanel } from '@/lib/editor/panels'
import { panelWidthCss } from '@/lib/editor/panelWidth'
import { useCanvasStore } from '@/lib/store'
import MainMenu from './MainMenu'
import PageSwitcher from './PageSwitcher'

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
      className={`pointer-events-auto flex min-w-0 items-center gap-0.5 rounded-lg p-1 ${isHeading ? '' : FLOATING_CLASS}`}
      style={isHeading ? { width: `calc(${panelWidthCss(width)} - 1rem)` } : undefined}
    >
      <MainMenu />
      <PageSwitcher />
      <IconButton
        label={PANEL_LABELS.leftPanel}
        isActive={isOpen}
        tipSide="bottom"
        onClick={() => togglePanel('left')}
        // 名前が読めないほど狭いときは、メニューの中の同じ項目から開く
        className={isHeading ? 'ml-auto' : '[@container_(max-width:21.4rem)]:hidden'}
      >
        <PanelLeftIcon />
      </IconButton>
    </div>
  )
}
