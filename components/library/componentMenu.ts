import type { MenuItem } from '@/components/ui/Menu'
import {
  COMPONENT_LABELS,
  confirmRemoveComponent,
  shortenName,
} from '@/lib/components/componentConstants'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { dependsOn } from '@/lib/components/library'
import { countUsage } from '@/lib/components/usage'
import { useCanvasStore, type CanvasStore } from '@/lib/store'

// 編集中の部品の中に、その部品（を含む部品）は置けない（入れ子が終わらなくなるため）
export const canPlace = ({ components, componentEdit }: CanvasStore, id: string): boolean =>
  !componentEdit || !dependsOn(components, id, componentEdit.componentId)

// 部品の操作。カードの「…」と右クリックで、同じものを出す
export const getComponentMenu = ({ id, variants = [] }: ComponentDefinition): MenuItem[][] => {
  const state = useCanvasStore.getState()
  const isEditing = !!state.componentEdit
  const isDisabled = !canPlace(state, id)
  const places = [{ id: 'place', name: COMPONENT_LABELS.baseVariant }, ...variants]
  return [
    ...(variants.length > 0
      ? [
          places.map((variant) => ({
            id: variant.id,
            label: `${shortenName(variant.name)}${COMPONENT_LABELS.place}`,
            isDisabled,
          })),
        ]
      : []),
    [
      { id: 'edit', label: COMPONENT_LABELS.editLong, isDisabled: isEditing },
      { id: 'addVariant', label: COMPONENT_LABELS.addVariant, isDisabled: isEditing },
      { id: 'rename', label: COMPONENT_LABELS.rename },
    ],
    [
      {
        id: 'remove',
        label: COMPONENT_LABELS.remove,
        isDanger: true,
        isDisabled: state.componentEdit?.componentId === id,
      },
    ],
  ]
}

interface ActionHandlers {
  onRename: () => void
  // 一覧から消える直前
  onRemove: () => void
}

export const runComponentAction = (
  { id, name, variants = [] }: ComponentDefinition,
  action: string,
  { onRename, onRemove }: ActionHandlers
): void => {
  const state = useCanvasStore.getState()
  if (action === 'edit') void state.startComponentEdit(id)
  else if (action === 'addVariant') void state.startComponentEdit(id, { isNewVariant: true })
  else if (action === 'rename') onRename()
  else if (action === 'remove') {
    if (!window.confirm(confirmRemoveComponent(name, countUsage(state, id)))) return
    onRemove()
    state.removeComponent(id)
  } else void state.insertInstance(id, undefined, variants.find((v) => v.id === action)?.id)
}
