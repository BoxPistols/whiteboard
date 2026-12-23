import type { Tool } from '@/types'
import { isInstance } from '../components/nodePaths'
import { copySelectionAsImage } from '../editor/exportBoard'
import { getSelectedRoots } from '../editor/objectGraph'
import { toggleAllPanels } from '../editor/panels'
import { getLastPointer } from '../editor/pointerPosition'
import type { StackMode } from '../editor/stackOrder'
import { pasteFromMenu, writeSystemClipboard } from '../editor/systemClipboard'
import { DEFAULT_LAYOUT, isFrame } from '../frames/frames'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'
import { stopTextEditing } from '../text/inlineEditor'
import type { AlignMode } from '../slices/editSlice'
import type { Command, CommandContext, CommandTable } from './commandTypes'
import {
  canCloseSelection,
  closeSelection,
  escape,
  hideSelection,
  lockSelection,
  openSelection,
  selectAll,
  selectSibling,
} from './selection'

const TOOLS: Tool[] = [
  'select',
  'hand',
  'frame',
  'rectangle',
  'circle',
  'diamond',
  'triangle',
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

// 書いている途中の文字を、確定してから実行する。確定しないと、書いた分が記録に残らない
const afterWriting =
  (run: Command['run']): Command['run'] =>
  (context) => {
    stopTextEditing(context.canvas)
    run(context)
  }

const toolCommands: CommandTable = Object.fromEntries(
  TOOLS.map((tool): [string, Command] => [
    `setTool:${tool}`,
    { run: ({ state }) => state.setSelectedTool(tool) },
  ])
)

const nudgeCommands: CommandTable = Object.fromEntries(
  DIRECTIONS.flatMap((direction): [string, Command][] =>
    [false, true].map((isBig) => [
      `nudge:${direction}${isBig ? ':big' : ''}`,
      {
        isEnabled: hasSelection,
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

const restack = (mode: StackMode): Command => ({
  isEnabled: hasSelection,
  run: ({ state }) => state.restackSelection(mode),
})

const editCommands: CommandTable = {
  undo: {
    isEnabled: ({ state }) => state.canUndo(),
    run: afterWriting(({ state }) => state.undo()),
  },
  redo: {
    isEnabled: ({ state }) => state.canRedo(),
    run: afterWriting(({ state }) => state.redo()),
  },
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
  selectAll: { run: selectAll },
  deselect: { run: escape },
  selectNext: { isEnabled: hasSelection, run: (context) => selectSibling(context, 1) },
  selectPrevious: { isEnabled: hasSelection, run: (context) => selectSibling(context, -1) },
  openSelection: {
    isEnabled: ({ active }) => !!active && active.type !== 'activeSelection',
    run: openSelection,
  },
  closeSelection: { isEnabled: canCloseSelection, run: closeSelection },
  lock: { isEnabled: hasSelection, run: lockSelection },
  hide: { isEnabled: hasSelection, run: hideSelection },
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
  group: {
    isEnabled: (context) => contentsOf(context).length > 1,
    run: ({ state }) => state.groupSelection(),
  },
  ungroup: {
    isEnabled: ({ canvas }) =>
      getSelectedRoots(canvas).some((o) => o.type === 'group' && !isInstance(o)),
    run: ({ state }) => state.ungroupSelection(),
  },
  frameSelection: {
    isEnabled: (context) =>
      contentsOf(context).length > 0 &&
      context.state.openGroupIds.length === 0 &&
      !isEditingComponent(context),
    run: ({ state }) => state.frameSelection(),
  },
  // フレームなら自動配置を切り替える。ほかの要素なら、自動で並ぶフレームに入れる
  autoLayout: {
    isEnabled: (context) =>
      isFrame(context.active) || structureCommands.frameSelection.isEnabled?.(context) === true,
    run: ({ state, active }) => {
      if (isFrame(active)) {
        state.setFrameLayout(active.data?.layout ? null : {})
        return
      }
      state.frameSelection()
      useCanvasStore.getState().setFrameLayout(DEFAULT_LAYOUT)
    },
  },
  createComponent: {
    isEnabled: (context) =>
      contentsOf(context).length > 0 && !isInstance(context.active) && !isEditingComponent(context),
    run: afterWriting(({ state }) => state.createComponentFromSelection()),
  },
  editComponent: {
    isEnabled: (context) => isInstance(context.active) && !isEditingComponent(context),
    run: ({ state }) => state.startComponentEdit(),
  },
  detachInstance: {
    isEnabled: ({ active }) => isInstance(active),
    run: ({ state }) => state.detachInstance(),
  },
}

const viewCommands: CommandTable = {
  resetZoom: { run: ({ state }) => state.resetZoom() },
  zoomIn: { run: ({ state }) => state.zoomIn() },
  zoomOut: { run: ({ state }) => state.zoomOut() },
  zoomToFit: { run: ({ state }) => state.zoomToFit() },
  zoomToSelection: { isEnabled: hasSelection, run: ({ state }) => state.zoomToSelection() },
  showShortcuts: { run: ({ state }) => state.setShowShortcutsModal(true) },
  togglePanels: { run: () => toggleAllPanels() },
}

// 操作の一覧。キー・右クリックメニュー・ツールバーは、すべてここを通して実行する
const COMMANDS: CommandTable = {
  ...toolCommands,
  ...nudgeCommands,
  ...alignCommands,
  ...editCommands,
  ...structureCommands,
  ...viewCommands,
}

const contextOf = (at?: CommandContext['at']): CommandContext | null => {
  const state = useCanvasStore.getState()
  const canvas = state.fabricCanvas
  return canvas ? { canvas, state, active: getActiveTarget(canvas), at } : null
}

export const canRunCommand = (id: string): boolean => {
  const command = COMMANDS[id]
  const context = contextOf()
  return !!command && !!context && (command.isEnabled?.(context) ?? true)
}

// 実行できたら true を返す
export const runCommand = (id: string, at?: CommandContext['at']): boolean => {
  const command = COMMANDS[id]
  const context = contextOf(at)
  if (!command || !context || command.isEnabled?.(context) === false) return false
  command.run(context)
  return true
}
