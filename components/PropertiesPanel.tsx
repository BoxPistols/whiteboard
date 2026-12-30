'use client'

import { ComponentIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { useShortcutText } from '@/hooks/useShortcutText'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import BoardSections from './properties/BoardSections'
import ComponentSection from './properties/ComponentSection'
import FrameSection from './properties/FrameSection'
import GeometrySection from './properties/GeometrySection'
import {
  FillSection,
  GroupColorsSection,
  MosaicSection,
  StrokeSection,
  TextSection,
} from './properties/StyleSections'

// 選んだ要素の詳しい設定。何も選んでいないときは、ボード全体の設定を出す
export default function PropertiesPanel() {
  const props = useCanvasStore((s) => s.selectedObjectProps)
  const selectedId = useCanvasStore((s) => s.selectedObjectId)
  const layerName = useCanvasStore(
    (s) => s.layers.find((l) => l.objectId === s.selectedObjectId)?.name
  )
  // 同じ部品だけを選んでいるときは、下の「編集」と取り違えないよう出さない
  const canCreate = useCanvasStore(
    ({ selectedObjectProps: selected }) =>
      !!selected && !selected.componentId && canRunCommand('createComponent')
  )
  const createText = useShortcutText()('createComponent')

  const count = props?.count ?? 1
  const title = !props
    ? PANEL_LABELS.board
    : count > 1
      ? `${count}${PANEL_LABELS.multiple}`
      : (layerName ?? PANEL_LABELS.properties)

  return (
    <div className="flex h-full flex-col">
      {/* 右端には、パネルを閉じるボタンが重なる */}
      <div className="flex h-12 flex-shrink-0 items-center gap-1 border-b border-line pl-3 pr-12 touch:h-[3.25rem] touch:pr-[3.75rem]">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
        {canCreate && (
          <IconButton
            label={createText.label}
            shortcut={createText.keys}
            tipSide="bottom"
            tipAlign="end"
            onClick={() => runCommand('createComponent')}
          >
            <ComponentIcon size={18} className="text-component" />
          </IconButton>
        )}
      </div>
      {/* 中身が要素の設定とボードの設定で入れ替わったら、いちばん上から出す */}
      <div
        key={props ? 'selection' : 'board'}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {props ? (
          <div key={selectedId}>
            <ComponentSection props={props} />
            <FrameSection props={props} />
            <MosaicSection props={props} />
            <FillSection props={props} />
            <StrokeSection props={props} />
            <TextSection props={props} />
            <GroupColorsSection props={props} />
            <GeometrySection props={props} />
          </div>
        ) : (
          <BoardSections />
        )}
      </div>
    </div>
  )
}
