'use client'

import Canvas from '@/components/Canvas'
import Dock from '@/components/board/Dock'
import EmptyGuide from '@/components/board/EmptyGuide'
import SelectionBar from '@/components/board/SelectionBar'
import TopBar from '@/components/board/TopBar'
import TopRightBar from '@/components/board/TopRightBar'
import LeftPanel from '@/components/LeftPanel'
import MobileSheet from '@/components/MobileSheet'
import NoticeArea from '@/components/NoticeArea'
import PropertiesPanel from '@/components/PropertiesPanel'
import ShortcutsModal from '@/components/ShortcutsModal'
import SidePanel from '@/components/SidePanel'
import TokenManagerModal from '@/components/TokenManagerModal'
import Tooltip from '@/components/ui/Tooltip'
import { useKeyboardInset } from '@/hooks/useKeyboardInset'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useSavedSettings } from '@/hooks/useSavedSettings'
import { useSaveShortcut } from '@/hooks/useSaveShortcut'
import { useSheetFolding } from '@/hooks/useSheetFolding'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { WIDE_QUERY } from '@/lib/editor/panels'
import { useCanvasStore } from '@/lib/store'

// 画面全体の配置。ボードを広く見せ、道具はその上に浮かせる。
// 広い画面ではパネルを左右に、狭い画面では下に出す
export default function Editor() {
  useSavedSettings()
  useKeyboardShortcuts()
  useSaveShortcut()
  useKeyboardInset()
  const isWide = useMediaQuery(WIDE_QUERY)
  useSheetFolding(isWide)
  const isLeftOpen = useCanvasStore((s) => s.showLeftPanel)
  const isRightOpen = useCanvasStore((s) => s.showRightPanel)
  const leftPanelWidth = useCanvasStore((s) => s.leftPanelWidth)
  const rightPanelWidth = useCanvasStore((s) => s.rightPanelWidth)
  const setLeftPanelWidth = useCanvasStore((s) => s.setLeftPanelWidth)
  const setRightPanelWidth = useCanvasStore((s) => s.setRightPanelWidth)
  const sheet = isRightOpen ? 'right' : isLeftOpen ? 'left' : null

  return (
    <main
      className={`relative flex h-dvh touch-none overflow-hidden bg-board text-ink ${isWide ? '' : 'flex-col'}`}
    >
      {isWide && isLeftOpen && (
        <SidePanel
          side="left"
          label={PANEL_LABELS.leftPanel}
          width={leftPanelWidth}
          onResize={setLeftPanelWidth}
        >
          <LeftPanel />
        </SidePanel>
      )}
      <div className="relative min-h-0 min-w-0 flex-1">
        <Canvas />
        <EmptyGuide />
        {isWide && <SelectionBar isFloating />}
        {(isWide || !sheet) && <Dock isWide={isWide} />}
        <NoticeArea />
      </div>
      {isWide && isRightOpen && (
        <SidePanel
          side="right"
          label={PANEL_LABELS.properties}
          width={rightPanelWidth}
          onResize={setRightPanelWidth}
        >
          <PropertiesPanel />
        </SidePanel>
      )}
      <TopBar isWide={isWide} />
      <TopRightBar isWide={isWide} />
      {!isWide && sheet && <MobileSheet side={sheet} />}

      <ShortcutsModal />
      <TokenManagerModal />
      <Tooltip />
    </main>
  )
}
