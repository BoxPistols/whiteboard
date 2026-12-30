import { COMPONENT_LABELS } from '../components/componentConstants'
import { EDITOR_LABELS, IMAGE_LABELS, PANEL_LABELS } from '../editor/labels'
import { getSelectedRoots } from '../editor/objectGraph'
import { getOpenSheet, isWideScreen } from '../editor/panels'
import { isFrame } from '../frames/frames'
import { getShortcutLabel } from '../shortcuts'
import { isUngroupable } from '../slices/ungroup'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'
import type { MenuOrigin } from './commandTypes'
import { canRunCommand } from './commands'

export interface BoardMenuItem {
  id: string
  label: string
  shortcut?: string
  isDanger?: boolean
  // オン・オフのある項目の状態
  isChecked?: boolean
}

export const UNLOCK_ID = 'unlock'

// キーの無い操作や、メニューでは言い方を変える操作の名前
const LABELS: Record<string, string> = {
  saveAsImage: EDITOR_LABELS.saveAsImage,
  saveAsJpg: EDITOR_LABELS.saveAsJpg,
  openImageDialog: IMAGE_LABELS.open,
  connectSelection: EDITOR_LABELS.connect,
  editComponent: COMPONENT_LABELS.editLong,
  resetInstance: COMPONENT_LABELS.reset,
  detachInstance: COMPONENT_LABELS.detachLong,
  addToSelection: EDITOR_LABELS.addToSelection,
  removeFromSelection: EDITOR_LABELS.removeFromSelection,
  fitToGrid: EDITOR_LABELS.fitToGrid,
  toggleGrid: EDITOR_LABELS.showGrid,
  toggleGridSnap: PANEL_LABELS.gridSnap,
}

const IMAGE_IDS = new Set(['copyAsImage', 'saveAsJpg', 'saveAsImage'])

const SELECTION_GROUPS = [
  ['addToSelection', 'removeFromSelection'],
  ['cut', 'copy', 'paste', 'duplicate'],
  ['copyAsImage', 'saveAsJpg', 'saveAsImage', 'openImageDialog'],
  ['editComponent', 'resetInstance', 'detachInstance', 'createComponent'],
  ['connectSelection', 'group', 'ungroup', 'frameSelection', 'autoLayout'],
  ['fitToGrid'],
  ['bringToFront', 'bringForward', 'sendBackward', 'sendToBack'],
  ['lock', 'hide'],
  ['delete'],
]
const EMPTY_GROUPS = [
  ['paste', 'selectAll'],
  ['toggleGrid', 'toggleGridSnap'],
  ['zoomToFit', 'togglePanels', 'showShortcuts'],
]

// 書いている文字の上で開いたとき。名前とキーは、要素に使うときと同じにする
const WRITING_MENU_ITEMS = ['cut', 'copy', 'paste', 'selectAll']

// オン・オフのある操作の、いまの状態
const getChecks = (): Record<string, boolean> => {
  const { gridEnabled, gridSnapEnabled } = useCanvasStore.getState()
  return { toggleGrid: gridEnabled, toggleGridSnap: gridSnapEnabled }
}

// 操作の名前。選んでいるものによって変わることがある
export const labelOf = (id: string): string => {
  const { fabricCanvas, shortcuts } = useCanvasStore.getState()
  const active = getActiveTarget(fabricCanvas)
  // 狭い画面で開くのは、右のパネルだけ。何も選んでいないため、中身はボードの設定になる
  if (id === 'togglePanels' && !isWideScreen() && !getOpenSheet()) return PANEL_LABELS.board
  if (id === 'autoLayout' && isFrame(active) && active.data?.layout) {
    return EDITOR_LABELS.stopAutoLayout
  }
  if (id === 'ungroup') {
    const roots = fabricCanvas ? getSelectedRoots(fabricCanvas).filter(isUngroupable) : []
    if (roots.length > 0 && roots.every(isFrame)) return EDITOR_LABELS.dissolveFrame
  }
  const label = LABELS[id] ?? shortcuts.find((s) => s.action === id)?.label ?? id
  // 角丸を選んだままなのを忘れていても、押す前に分かるようにする
  const isRounded = IMAGE_IDS.has(id) && useCanvasStore.getState().imageStyle.isRounded
  return isRounded ? `${label}${IMAGE_LABELS.roundedSuffix}` : label
}

// 右クリックメニューの項目。いま使えるものだけを並べる
export const getBoardMenu = (isOnLocked: boolean, origin?: MenuOrigin): BoardMenuItem[][] => {
  const { fabricCanvas, shortcuts } = useCanvasStore.getState()
  const isSelected = !!getActiveTarget(fabricCanvas)
  const checks = getChecks()
  const groups = (isSelected ? SELECTION_GROUPS : EMPTY_GROUPS).map((ids) =>
    ids
      .filter((id) => canRunCommand(id, origin))
      .map((id) => ({
        id,
        label: labelOf(id),
        shortcut: getShortcutLabel(id, shortcuts),
        isDanger: id === 'delete',
        isChecked: checks[id],
      }))
  )
  const unlock = isOnLocked ? [[{ id: UNLOCK_ID, label: EDITOR_LABELS.unlock }]] : []
  return [...unlock, ...groups].filter((items) => items.length > 0)
}

// 書いている文字の上で開いたメニューの項目。その文字だけに効く
export const getWritingMenu = (): BoardMenuItem[][] => {
  const { shortcuts } = useCanvasStore.getState()
  const items = WRITING_MENU_ITEMS.filter((id) => canRunCommand(`writing:${id}`)).map((id) => ({
    id: `writing:${id}`,
    label: labelOf(id),
    shortcut: getShortcutLabel(id, shortcuts),
  }))
  return items.length > 0 ? [items] : []
}
