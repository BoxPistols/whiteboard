import { COMPONENT_LABELS } from '../components/componentConstants'
import { EDITOR_LABELS } from '../editor/labels'
import { isFrame } from '../frames/frames'
import { getShortcutLabel } from '../shortcuts'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'
import { canRunCommand } from './commands'

export interface BoardMenuItem {
  id: string
  label: string
  shortcut?: string
  isDanger?: boolean
}

export const UNLOCK_ID = 'unlock'

// キーの無い操作や、メニューでは言い方を変える操作の名前
const LABELS: Record<string, string> = {
  editComponent: COMPONENT_LABELS.editLong,
  detachInstance: COMPONENT_LABELS.detachLong,
}

const SELECTION_GROUPS = [
  ['cut', 'copy', 'copyAsImage', 'paste', 'duplicate'],
  ['editComponent', 'detachInstance', 'createComponent'],
  ['group', 'ungroup', 'frameSelection', 'autoLayout'],
  ['bringToFront', 'bringForward', 'sendBackward', 'sendToBack'],
  ['lock', 'hide'],
  ['delete'],
]
const EMPTY_GROUPS = [
  ['paste', 'selectAll'],
  ['zoomToFit', 'togglePanels', 'showShortcuts'],
]

// 書いている文字の上で開いたとき。名前とキーは、要素に使うときと同じにする
const WRITING_ACTIONS = ['cut', 'copy', 'paste', 'selectAll']

const labelOf = (id: string): string => {
  const { fabricCanvas, shortcuts } = useCanvasStore.getState()
  const active = getActiveTarget(fabricCanvas)
  if (id === 'autoLayout' && isFrame(active) && active.data?.layout) {
    return EDITOR_LABELS.stopAutoLayout
  }
  return LABELS[id] ?? shortcuts.find((s) => s.action === id)?.label ?? id
}

// 右クリックメニューの項目。いま使えるものだけを並べる
export const getBoardMenu = (isOnLocked: boolean): BoardMenuItem[][] => {
  const { fabricCanvas, shortcuts } = useCanvasStore.getState()
  const isSelected = !!getActiveTarget(fabricCanvas)
  const groups = (isSelected ? SELECTION_GROUPS : EMPTY_GROUPS).map((ids) =>
    ids
      .filter((id) => canRunCommand(id))
      .map((id) => ({
        id,
        label: labelOf(id),
        shortcut: getShortcutLabel(id, shortcuts),
        isDanger: id === 'delete',
      }))
  )
  const unlock = isOnLocked ? [[{ id: UNLOCK_ID, label: EDITOR_LABELS.unlock }]] : []
  return [...unlock, ...groups].filter((items) => items.length > 0)
}

// 書いている文字の上で開いたメニューの項目。その文字だけに効く
export const getWritingMenu = (): BoardMenuItem[][] => {
  const { shortcuts } = useCanvasStore.getState()
  const items = WRITING_ACTIONS.filter((id) => canRunCommand(`writing:${id}`)).map((id) => ({
    id: `writing:${id}`,
    label: labelOf(id),
    shortcut: getShortcutLabel(id, shortcuts),
  }))
  return items.length > 0 ? [items] : []
}
