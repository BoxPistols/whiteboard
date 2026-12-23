'use client'

import { useRef } from 'react'
import { ChevronDownIcon } from '@/components/icons'
import type { MenuItem } from '@/components/ui/Menu'
import MenuButton from '@/components/ui/MenuButton'
import TextInput from '@/components/ui/TextInput'
import { useRenaming } from '@/hooks/useRenaming'
import {
  COMPONENT_LABELS,
  confirmRemoveVariant,
  shortenName,
} from '@/lib/components/componentConstants'
import { focusMenuButton } from '@/lib/dom/focusReturn'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

const BASE_ID = 'base'
const ADD_ID = 'add'
const RENAME_ID = 'rename'
const REMOVE_ID = 'remove'

interface VariantControlProps {
  componentId: string
  variantId?: string
  // まとめて選んだ部品で、バリアントがそろっていない
  isMixed?: boolean
}

// 選んでいる部品の種類（バリアント）を切り替える。追加・名前の変更・削除もここから行う
export default function VariantControl({ componentId, variantId, isMixed }: VariantControlProps) {
  const definition = useCanvasStore((s) => s.components.find((c) => c.id === componentId))
  const isEditing = useCanvasStore((s) => !!s.componentEdit)
  const ref = useRef<HTMLDivElement>(null)
  const { renamingId, startRenaming, endRenaming } = useRenaming(() => focusMenuButton(ref.current))
  if (!definition) return null
  const variants = definition.variants ?? []
  const current = variants.find((v) => v.id === variantId)
  const currentName = isMixed ? PANEL_LABELS.mixed : (current?.name ?? COMPONENT_LABELS.baseVariant)

  const getGroups = (): MenuItem[][] => [
    [
      { id: BASE_ID, label: COMPONENT_LABELS.baseVariant, isChecked: !isMixed && !current },
      ...variants.map(({ id, name }) => ({
        id,
        label: shortenName(name),
        isChecked: id === current?.id,
      })),
    ],
    ...(isEditing
      ? []
      : [
          [
            { id: ADD_ID, label: COMPONENT_LABELS.addVariant },
            ...(current
              ? [
                  {
                    id: RENAME_ID,
                    label: `${shortenName(current.name)}${COMPONENT_LABELS.renameOf}`,
                  },
                ]
              : []),
          ],
          ...(current
            ? [
                [
                  {
                    id: REMOVE_ID,
                    label: `${shortenName(current.name)}${COMPONENT_LABELS.removeOf}`,
                    isDanger: true,
                  },
                ],
              ]
            : []),
        ]),
  ]
  const select = (id: string) => {
    const { setInstanceVariant, startComponentEdit, removeVariant } = useCanvasStore.getState()
    if (id === ADD_ID) void startComponentEdit(componentId, { isNewVariant: true })
    else if (id === RENAME_ID) {
      if (current) startRenaming(current.id)
    } else if (id === REMOVE_ID) {
      if (current && window.confirm(confirmRemoveVariant(current.name))) {
        void removeVariant(componentId, current.id)
      }
    } else void setInstanceVariant(id === BASE_ID ? undefined : id)
  }

  const rename = (next: string) => {
    const { renameVariant, flushHistory } = useCanvasStore.getState()
    endRenaming()
    if (!current || !next.trim()) return
    renameVariant(componentId, current.id, next.trim())
    // 打った後すぐにほかの操作をすると、1回の取り消しで両方が戻ってしまうため、間を置かずに記録する
    flushHistory()
  }

  return (
    <div ref={ref} className="flex flex-shrink-0">
      {current && current.id === renamingId ? (
        <div className="w-[7.5rem]">
          <TextInput
            label={COMPONENT_LABELS.variantName}
            value={current.name}
            isAutoFocus
            onCommit={rename}
            onCancel={endRenaming}
          />
        </div>
      ) : (
        <MenuButton
          label={COMPONENT_LABELS.variant}
          value={currentName}
          getGroups={getGroups}
          onSelect={select}
          side="top"
          className="gap-1 px-2 text-sm"
        >
          <span className="max-w-[7.5rem] truncate">{currentName}</span>
          <ChevronDownIcon size={16} className="text-sub" />
        </MenuButton>
      )}
    </div>
  )
}
