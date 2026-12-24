'use client'

import ColorButton from '@/components/color/ColorButton'
import NumberInput from '@/components/ui/NumberInput'
import PanelSection from '@/components/ui/PanelSection'
import Switch from '@/components/ui/Switch'
import TextInput from '@/components/ui/TextInput'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import ColorRow from './ColorRow'

const GRID_SIZE = { min: 5, max: 100 }
const GRID_OPACITY = { min: 5, max: 100 }
const NUDGE = { min: 1, max: 100 }

function GridSection() {
  const isShown = useCanvasStore((s) => s.gridEnabled)
  const isSnapping = useCanvasStore((s) => s.gridSnapEnabled)
  const gridSize = useCanvasStore((s) => s.gridSize)
  const gridColor = useCanvasStore((s) => s.gridColor)
  const gridOpacity = useCanvasStore((s) => s.gridOpacity)
  const { toggleGrid, toggleGridSnap, setGridSize, setGridColor, setGridOpacity } =
    useCanvasStore.getState()
  return (
    <PanelSection title={PANEL_LABELS.grid}>
      <Switch label={PANEL_LABELS.gridShow} isOn={isShown} onChange={toggleGrid} />
      <Switch label={PANEL_LABELS.gridSnap} isOn={isSnapping} onChange={toggleGridSnap} />
      {/* 値が読めないほど狭いときは、濃さを次の行に送る */}
      <div className="flex flex-wrap items-center gap-1.5">
        <ColorButton
          label={PANEL_LABELS.gridColor}
          side="bottom"
          align="end"
          hasTransparent={false}
          value={gridColor}
          onChange={setGridColor}
        />
        <NumberInput
          label={PANEL_LABELS.gridSize}
          mark={PANEL_LABELS.gridSize}
          value={gridSize}
          onChange={setGridSize}
          {...GRID_SIZE}
          className="flex-[1_1_5.6rem]"
        />
        <NumberInput
          label={PANEL_LABELS.gridOpacity}
          mark={PANEL_LABELS.gridOpacity}
          unit="%"
          value={gridOpacity}
          onChange={setGridOpacity}
          {...GRID_OPACITY}
          className="flex-[1_1_5.6rem]"
        />
      </div>
    </PanelSection>
  )
}

function NotesSection() {
  const page = useCanvasStore((s) => s.pages.find((p) => p.id === s.currentPageId))
  const updatePageNotes = useCanvasStore((s) => s.updatePageNotes)
  if (!page) return null
  return (
    <PanelSection title={PANEL_LABELS.notes}>
      <TextInput
        key={page.id}
        label={PANEL_LABELS.notes}
        placeholder={PANEL_LABELS.notesHint}
        value={page.notes ?? ''}
        onCommit={(notes) => updatePageNotes(page.id, notes)}
        isMultiline
        className="min-h-[72px]"
      />
    </PanelSection>
  )
}

function BehaviorSection() {
  const nudgeAmount = useCanvasStore((s) => s.nudgeAmount)
  const setNudgeAmount = useCanvasStore((s) => s.setNudgeAmount)
  const autoInvertText = useCanvasStore((s) => s.autoInvertText)
  const setAutoInvertText = useCanvasStore((s) => s.setAutoInvertText)
  return (
    <PanelSection title={PANEL_LABELS.behavior}>
      <Switch
        label={PANEL_LABELS.autoTextColor}
        isOn={autoInvertText}
        onChange={setAutoInvertText}
      />
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-sm">{PANEL_LABELS.nudge}</span>
        <NumberInput
          label={PANEL_LABELS.nudge}
          value={nudgeAmount}
          onChange={setNudgeAmount}
          {...NUDGE}
          className="w-[4.25rem] flex-shrink-0"
        />
      </div>
    </PanelSection>
  )
}

// 何も選んでいないときに出す、ボード全体の設定
export default function BoardSections() {
  const background = useCanvasStore((s) => s.canvasBackground)
  const setCanvasBackground = useCanvasStore((s) => s.setCanvasBackground)
  return (
    <>
      <PanelSection title={PANEL_LABELS.background}>
        <ColorRow
          label={PANEL_LABELS.background}
          hasTransparent={false}
          value={background}
          onChange={setCanvasBackground}
        />
      </PanelSection>
      <GridSection />
      <BehaviorSection />
      <NotesSection />
    </>
  )
}
