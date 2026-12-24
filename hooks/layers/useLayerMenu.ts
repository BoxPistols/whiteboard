import { useCallback, useRef, useState } from 'react'
import type { MenuItem } from '@/components/ui/Menu'
import { labelOf } from '@/lib/commands/boardMenu'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { isTypingTarget } from '@/lib/dom/focus'
import { isKeyboardFocus } from '@/lib/dom/focusReturn'
import { isTouchPointer } from '@/lib/dom/pointer'
import { EDITOR_LABELS, LAYER_MENU_LABELS } from '@/lib/editor/labels'
import { selectLayers } from '@/lib/editor/layerSelection'
import {
  findStepPlace,
  getLayerTree,
  pickOutermost,
  toggleSelected,
  type LayerPlace,
} from '@/lib/editor/layerTree'
import { getShortcutLabel } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'
import { findRowElement, layerIdAt, releaseFocus } from './layerElements'
import { RENAME_KEY } from '@/lib/dom/keys'
import { selectFromList } from './useRevealSelection'

// ボードと同じ操作は、ボードと同じ呼び方・同じ処理にする
const UNGROUP = 'ungroup'
const TOGGLE_SELECTED = 'toggleSelected'

type LayerAction = keyof typeof LAYER_MENU_LABELS | typeof UNGROUP | typeof TOGGLE_SELECTED
type LayerMenuItem = Exclude<LayerAction, typeof TOGGLE_SELECTED>

interface OpenMenu {
  at: { x: number; y: number } | HTMLElement
  groups: MenuItem[][]
  isFromKey: boolean
}

// 選んでいるレイヤー（入れ物ごと選んだ中身は除く）と、1つだけのときに前後へ動かせる先
const readSelection = () => {
  const { layers, selectedLayerIds, componentEdit } = useCanvasStore.getState()
  const tree = getLayerTree(layers)
  const picked = pickOutermost(tree, selectedLayerIds)
  const only = picked.length === 1 ? picked[0] : undefined
  const placeOf = (step: 1 | -1) =>
    only ? findStepPlace(tree, only, step, componentEdit?.baselineIds) : null
  return { picked, only, forward: placeOf(-1), backward: placeOf(1) }
}

// 選んでいるレイヤーに、いま使える操作だけを並べる
const getLayerMenu = (): MenuItem[][] => {
  const { fabricCanvas: canvas, shortcuts, componentEdit } = useCanvasStore.getState()
  const { picked, only, forward, backward } = readSelection()
  const item = (id: LayerMenuItem, rest: Partial<MenuItem> = {}): MenuItem => ({
    id,
    label: id === UNGROUP ? labelOf(id) : LAYER_MENU_LABELS[id],
    ...rest,
  })
  const keyOf = (action: string) => ({ shortcut: getShortcutLabel(action, shortcuts) })
  // 複製とグループの解除はボードの選択に対して行うため、フォルダなど、ボードで選べていないものがあれば出さない
  const onBoard = new Set(canvas?.getActiveObjects().map((o) => o.data?.id))
  const isOnBoard = picked.every((l) => onBoard.has(l.objectId))
  return [
    only ? [item('rename', { shortcut: RENAME_KEY })] : [],
    [
      // 部品の中身にはフォルダを残せないため、部品の編集中はまとめない
      ...(componentEdit ? [] : [item(only?.type === 'FRAME' ? 'dissolve' : 'group')]),
      ...(isOnBoard && canRunCommand(UNGROUP) ? [item(UNGROUP, keyOf(UNGROUP))] : []),
      ...(only
        ? [
            item('forward', { isDisabled: !forward, ...keyOf('bringForward') }),
            item('backward', { isDisabled: !backward, ...keyOf('sendBackward') }),
          ]
        : []),
    ],
    [
      picked.every((l) => !l.visible) ? item('show') : item('hide', keyOf('hide')),
      picked.every((l) => l.locked) ? item('unlock') : item('lock', keyOf('lock')),
    ],
    [
      ...(isOnBoard ? [item('duplicate', keyOf('duplicate'))] : []),
      item('remove', { isDanger: true, ...keyOf('delete') }),
    ],
  ].filter((items) => items.length > 0)
}

// 指では ⌘ や Shift を押せないため、長押しのメニューから、選択に足したり外したりできるようにする。
// selected は、押す前の選択
const getToggleMenu = (id: string, selected: string[]): MenuItem[][] => {
  const isSelected = selected.includes(id)
  if (!isTouchPointer() || selected.length < (isSelected ? 2 : 1)) return []
  const label = isSelected ? EDITOR_LABELS.removeFromSelection : EDITOR_LABELS.addToSelection
  return [[{ id: TOGGLE_SELECTED, label }]]
}

// 行の右クリック（指では長押しか「…」）と、余白の右クリックで開くメニュー
export const useLayerMenu = (onRename: (id: string, isFromKey: boolean) => void) => {
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  // メニューを開いた行と、その前の選択
  const pressed = useRef<{ id: string; selected: string[] } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  const handleContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    if (isTypingTarget(e.target) || !e.currentTarget.contains(e.target as Node)) return
    e.preventDefault()
    const id = layerIdAt(e.target)
    if (!id && useCanvasStore.getState().componentEdit) return
    // キーで開いたときは行のそばに出し、閉じた後も行にフォーカスを残す
    const isFromKey = isKeyboardFocus()
    if (!isFromKey) releaseFocus()
    const { selectedLayerIds: selected } = useCanvasStore.getState()
    pressed.current = id ? { id, selected } : null
    if (id && !selected.includes(id)) selectFromList([id])
    const row = isFromKey && id ? findRowElement(e.currentTarget, id) : undefined
    setMenu({
      at: row ?? { x: e.clientX, y: e.clientY },
      groups: id
        ? [...getToggleMenu(id, selected), ...getLayerMenu()]
        : [[{ id: 'createFolder', label: LAYER_MENU_LABELS.createFolder }]],
      isFromKey,
    })
  }

  const isFromKey = !!menu?.isFromKey
  const runAction = useCallback(
    (action: string) => {
      const state = useCanvasStore.getState()
      const { picked, only, forward, backward } = readSelection()
      const ids = picked.map((l) => l.id)
      const moveTo = (place: LayerPlace | null) => {
        if (!place) return
        state.moveLayers(ids, place.parentId, place.index)
        selectFromList(ids)
      }
      const actions: Record<LayerAction, () => void> = {
        toggleSelected: () => {
          if (!pressed.current) return
          const { id, selected } = pressed.current
          selectFromList(toggleSelected(getLayerTree(state.layers), selected, id))
        },
        rename: () => only && onRename(only.id, isFromKey),
        group: () => {
          state.groupLayersIntoFolder(ids)
          selectLayers(useCanvasStore.getState().selectedLayerIds)
        },
        dissolve: () => {
          state.dissolveFolder(ids[0])
          selectLayers(useCanvasStore.getState().selectedLayerIds)
        },
        ungroup: () => void runCommand(UNGROUP),
        forward: () => moveTo(forward),
        backward: () => moveTo(backward),
        show: () => state.setLayersVisible(ids, true),
        hide: () => state.setLayersVisible(ids, false),
        lock: () => state.setLayersLocked(ids, true),
        unlock: () => state.setLayersLocked(ids, false),
        duplicate: () => void state.duplicateSelection(),
        remove: () => state.removeLayers(ids),
        createFolder: () => {
          state.createFolder()
          const { id } = useCanvasStore.getState().layers[0]
          selectLayers([id])
          // 指の端末では、開いたキーボードで一覧が隠れるため、続けて名前を付けることはしない
          if (!isTouchPointer()) onRename(id, isFromKey)
        },
      }
      actions[action as LayerAction]()
    },
    [onRename, isFromKey]
  )

  return { menu, closeMenu, runAction, getLayerMenu, handleContextMenu }
}
