import type { Tool } from '@/types'
import { isPointerHeld } from '../canvas/pointerAction'
import { hasInstanceChanges } from '../components/instanceChanges'
import { isInstance } from '../components/nodePaths'
import { getSameInstances } from '../components/selectedInstances'
import { focusBoard } from '../dom/focus'
import {
  copySelectionAsImage,
  saveSelectionAsImage,
  saveSelectionAsJpg,
} from '../editor/exportBoard'
import { canFitToGrid } from '../editor/gridFit'
import { getSelectedRoots } from '../editor/objectGraph'
import { toggleAllPanels } from '../editor/panels'
import { getLastPointer } from '../editor/pointerPosition'
import { canFocusSelectionBar, focusSelectionBar } from '../editor/selectionBar'
import type { StackMode } from '../editor/stackOrder'
import { pasteFromMenu, writeSystemClipboard } from '../editor/systemClipboard'
import { isFrame } from '../frames/frames'
import { useCanvasStore } from '../store'
import { isUngroupable } from '../slices/ungroup'
import { getActiveTarget } from '../text/editingOwner'
import type { AlignMode } from '../slices/editSlice'
import { toggleBoldCommand } from './bold'
import type { Command, CommandContext, CommandTable, MenuOrigin } from './commandTypes'
import { connectCommand } from './connect'
import { redoCommand, undoCommand } from './history'
import { lockCommand, hideCommand } from './lockHide'
import { addToSelectionCommand, removeFromSelectionCommand } from './pressSelection'
import {
  canCloseSelection,
  canOpenSelection,
  closeSelection,
  escape,
  openSelection,
  selectAll,
  selectSibling,
} from './selection'
import { writingCommands } from './writing'

const TOOLS: Tool[] = [
  'select',
  'hand',
  'frame',
  'rectangle',
  'circle',
  'diamond',
  'triangle',
  'mosaic',
  'line',
  'arrow',
  'text',
  'pencil',
  'eraser',
  'sticky',
]
const DIRECTIONS = ['up', 'down', 'left', 'right'] as const
const ALIGN_MODES: AlignMode[] = [
  'left',
  'center',
  'right',
  'top',
  'middle',
  'bottom',
  'distributeH',
  'distributeV',
]

const hasSelection = ({ active }: CommandContext): boolean => !!active
const isEditingComponent = ({ state }: CommandContext): boolean => !!state.componentEdit
const contentsOf = ({ canvas }: CommandContext) =>
  getSelectedRoots(canvas).filter((o) => !isFrame(o))
const hasDefinition = ({ active, state }: CommandContext): boolean => {
  const [instance] = getSameInstances(active)
  return !!instance && state.components.some((c) => c.id === instance.data?.componentId)
}

const toolCommands: CommandTable = Object.fromEntries(
  TOOLS.map((tool): [string, Command] => [
    `setTool:${tool}`,
    {
      run: ({ state }) => {
        state.setSelectedTool(tool)
        // ボタンにフォーカスがあっても、続けて Enter や Space をボードで使えるようにする
        focusBoard()
      },
    },
  ])
)

const nudgeCommands: CommandTable = Object.fromEntries(
  DIRECTIONS.flatMap((direction): [string, Command][] =>
    [false, true].map((isBig) => [
      `nudge:${direction}${isBig ? ':big' : ''}`,
      {
        isEnabled: hasSelection,
        isContinuous: true,
        run: ({ state }) => state.moveSelectedObject(direction, isBig),
      },
    ])
  )
)

const alignCommands: CommandTable = Object.fromEntries(
  ALIGN_MODES.map((mode): [string, Command] => [
    `align:${mode}`,
    {
      isEnabled: (context) => contentsOf(context).length >= (mode.startsWith('dist') ? 3 : 2),
      run: ({ state }) => state.alignSelection(mode),
    },
  ])
)

const gridCommands: CommandTable = {
  fitToGrid: {
    isEnabled: ({ canvas, state }) =>
      getSelectedRoots(canvas).some((o) => canFitToGrid(canvas, state.layers, o)),
    run: ({ state }) => state.fitSelectionToGrid(),
  },
  toggleGrid: { isContinuous: true, run: ({ state }) => state.toggleGrid() },
  toggleGridSnap: { isContinuous: true, run: ({ state }) => state.toggleGridSnap() },
}

const restack = (mode: StackMode): Command => ({
  isEnabled: hasSelection,
  run: ({ state }) => state.restackSelection(mode),
})

const editCommands: CommandTable = {
  undo: undoCommand,
  redo: redoCommand,
  toggleBold: toggleBoldCommand,
  copy: {
    isEnabled: hasSelection,
    run: ({ state }) => {
      const data = state.copySelection()
      if (data) writeSystemClipboard(data)
    },
  },
  cut: {
    isEnabled: hasSelection,
    run: ({ state }) => {
      const data = state.cutSelection()
      if (data) writeSystemClipboard(data)
    },
  },
  copyAsImage: {
    isEnabled: hasSelection,
    run: ({ canvas }) => void copySelectionAsImage(canvas),
  },
  saveAsImage: { isEnabled: hasSelection, run: ({ canvas }) => saveSelectionAsImage(canvas) },
  saveAsJpg: { isEnabled: hasSelection, run: ({ canvas }) => saveSelectionAsJpg(canvas) },
  // 形（そのまま・角丸）を選んでから、画像にする
  openImageDialog: { isEnabled: hasSelection, run: ({ state }) => state.setShowImageDialog(true) },
  paste: { run: ({ canvas, at }) => void pasteFromMenu(canvas, at ?? getLastPointer(canvas)) },
  pasteInPlace: {
    isEnabled: ({ state }) => !!state.clipboard,
    run: ({ state }) => void state.pasteClipboard({ inPlace: true }),
  },
  duplicate: { isEnabled: hasSelection, run: ({ state }) => void state.duplicateSelection() },
  // フォルダは、一覧でだけ選べる
  delete: {
    isEnabled: ({ active, state }) => !!active || state.selectedLayerIds.length > 0,
    run: ({ state }) => state.deleteSelection(),
  },
  // 書いている途中の文字は終わらせず、書いた所までを残す
  save: { isContinuous: true, run: ({ state }) => void state.saveNow() },
  selectAll: { run: selectAll },
  addToSelection: addToSelectionCommand,
  removeFromSelection: removeFromSelectionCommand,
  deselect: { run: escape },
  selectNext: { isEnabled: hasSelection, run: (context) => selectSibling(context, 1) },
  selectPrevious: { isEnabled: hasSelection, run: (context) => selectSibling(context, -1) },
  openSelection: { isEnabled: canOpenSelection, run: openSelection },
  closeSelection: { isEnabled: canCloseSelection, run: closeSelection },
  focusSelectionBar: {
    isEnabled: canFocusSelectionBar,
    isContinuous: true,
    run: focusSelectionBar,
  },
  lock: lockCommand,
  hide: hideCommand,
  toggleScaleMode: {
    run: ({ state }) => {
      const isOn = !state.scaleMode
      state.setSelectedTool('select')
      state.setScaleMode(isOn)
    },
  },
  bringToFront: restack('front'),
  sendToBack: restack('back'),
  bringForward: restack('forward'),
  sendBackward: restack('backward'),
}

const structureCommands: CommandTable = {
  connectSelection: connectCommand,
  group: {
    isEnabled: (context) => contentsOf(context).length > 1,
    run: ({ state }) => state.groupSelection(),
  },
  ungroup: {
    isEnabled: ({ canvas }) => getSelectedRoots(canvas).some(isUngroupable),
    run: ({ state }) => state.ungroupSelection(),
  },
  frameSelection: {
    isEnabled: (context) =>
      contentsOf(context).length > 0 && context.state.openGroupIds.length === 0,
    run: ({ state }) => state.frameSelection(),
  },
  // フレームなら自動配置を切り替える。ほかの要素なら、自動で並ぶフレームに入れる
  autoLayout: {
    isEnabled: (context) =>
      isFrame(context.active) || structureCommands.frameSelection.isEnabled?.(context) === true,
    run: ({ state, active }) => {
      if (isFrame(active)) state.setFrameLayout(active.data?.layout ? null : {})
      else state.frameSelection({})
    },
  },
  // フレームは、1つだけ選んでいても、中身ごと部品にできる
  createComponent: {
    isEnabled: (context) =>
      getSelectedRoots(context.canvas).length > 0 &&
      !isInstance(context.active) &&
      !isEditingComponent(context),
    run: ({ state }) => void state.createComponentFromSelection(),
  },
  // 部品の操作は、同じ部品ならいくつ選んでいても、まとめて行える
  editComponent: {
    isEnabled: (context) => hasDefinition(context) && !isEditingComponent(context),
    run: ({ state }) => void state.startComponentEdit(),
  },
  resetInstance: {
    isEnabled: (context) =>
      getSameInstances(context.active).some(hasInstanceChanges) && hasDefinition(context),
    run: ({ state }) => void state.resetInstance(),
  },
  detachInstance: {
    isEnabled: ({ active }) => getSameInstances(active).length > 0,
    run: ({ state }) => state.detachInstance(),
  },
}

const viewCommands: CommandTable = {
  resetZoom: { isContinuous: true, run: ({ state }) => state.resetZoom() },
  zoomIn: { isContinuous: true, run: ({ state }) => state.zoomIn() },
  zoomOut: { isContinuous: true, run: ({ state }) => state.zoomOut() },
  zoomToFit: { isContinuous: true, run: ({ state }) => state.zoomToFit() },
  zoomToSelection: {
    isEnabled: hasSelection,
    isContinuous: true,
    run: ({ state }) => state.zoomToSelection(),
  },
  showShortcuts: { isContinuous: true, run: ({ state }) => state.setShowShortcutsModal(true) },
  togglePanels: { isContinuous: true, run: () => toggleAllPanels() },
}

// 操作の一覧。キー・右クリックメニュー・ツールバーは、すべてここを通して実行する
const COMMANDS: CommandTable = {
  ...toolCommands,
  ...nudgeCommands,
  ...alignCommands,
  ...gridCommands,
  ...editCommands,
  ...writingCommands,
  ...structureCommands,
  ...viewCommands,
}

const contextOf = (origin?: MenuOrigin): CommandContext | null => {
  const state = useCanvasStore.getState()
  const canvas = state.fabricCanvas
  return canvas ? { ...origin, canvas, state, active: getActiveTarget(canvas) } : null
}

export const canRunCommand = (id: string, origin?: MenuOrigin): boolean => {
  const command = COMMANDS[id]
  const context = contextOf(origin)
  return !!command && !!context && (command.isEnabled?.(context) ?? true)
}

// 引いている・描いている途中に受け付ける操作は、やめることと、見え方を変えることだけにする。
// ほかの操作では、つかんでいる要素が消えたり入れ替わったりして、続きを動かせなくなる
const canRunWhileHeld = (id: string): boolean => id === 'deselect' || id in viewCommands

// 実行できたら true を返す
export const runCommand = (id: string, origin?: MenuOrigin): boolean => {
  const { fabricCanvas: canvas, commitEdits } = useCanvasStore.getState()
  const isHeld = !!canvas && isPointerHeld(canvas)
  if ((isHeld && !canRunWhileHeld(id)) || !canRunCommand(id, origin)) return false
  const command = COMMANDS[id]
  // 引いている途中の姿は、履歴に残さない
  if (!command.isContinuous && !isHeld) commitEdits()
  // 空の文字を書きかけていたときなど、確定した後では対象が無くなっていることがある
  const context = contextOf(origin)
  if (context && command.isEnabled?.(context) !== false) command.run(context)
  return true
}
