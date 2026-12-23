'use client'

import { ChevronDownIcon } from '@/components/icons'
import type { MenuItem } from '@/components/ui/Menu'
import MenuButton from '@/components/ui/MenuButton'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { useCanvasStore } from '@/lib/store'

const BASE_ID = 'base'
const ADD_ID = 'add'

interface VariantControlProps {
  componentId: string
  variantId?: string
}

// 選んでいる部品の種類（バリアント）を切り替える
export default function VariantControl({ componentId, variantId }: VariantControlProps) {
  const definition = useCanvasStore((s) => s.components.find((c) => c.id === componentId))
  const isEditing = useCanvasStore((s) => !!s.componentEdit)
  if (!definition) return null
  const variants = definition.variants ?? []
  const current = variants.find((v) => v.id === variantId)

  const getGroups = (): MenuItem[][] => [
    [
      { id: BASE_ID, label: COMPONENT_LABELS.baseVariant, isChecked: !current },
      ...variants.map(({ id, name }) => ({ id, label: name, isChecked: id === current?.id })),
    ],
    ...(isEditing ? [] : [[{ id: ADD_ID, label: COMPONENT_LABELS.addVariant }]]),
  ]
  const select = (id: string) => {
    const { setInstanceVariant, startComponentEdit } = useCanvasStore.getState()
    if (id === ADD_ID) void startComponentEdit(componentId, { isNewVariant: true })
    else void setInstanceVariant(id === BASE_ID ? undefined : id)
  }

  return (
    <MenuButton
      label={COMPONENT_LABELS.variant}
      getGroups={getGroups}
      onSelect={select}
      side="top"
      className="gap-1 px-2 text-sm"
    >
      <span className="max-w-[120px] truncate">
        {current?.name ?? COMPONENT_LABELS.baseVariant}
      </span>
      <ChevronDownIcon size={16} className="text-sub" />
    </MenuButton>
  )
}
