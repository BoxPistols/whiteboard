import type { fabric } from 'fabric'
import { useCanvasStore } from '../store'
import { getEditingOwner } from '../text/editingOwner'
import { getInputSteps, stepInput } from '../text/inputHistory'
import { getActiveEditor } from '../text/writing'
import type { Command } from './commandTypes'

// 置いただけで、まだ何も書いていない文字か
const isWritingBlank = (canvas: fabric.Canvas): boolean => {
  const editor = getActiveEditor(canvas)
  return !!editor && !getEditingOwner(editor) && !editor.text?.trim()
}

// 書いている途中は、入力を続けたまま、打った分を戻す。
// 打った分を戻し終えたら、書いている文字を確定して、ボードの操作を戻す
export const undoCommand: Command = {
  isContinuous: true,
  isEnabled: ({ canvas, state }) =>
    getInputSteps(canvas).undo || isWritingBlank(canvas) || state.canUndo(),
  run: ({ canvas, state }) => {
    if (stepInput(canvas, 'undo')) return
    const isBlank = isWritingBlank(canvas)
    state.commitEdits()
    // 置いただけの文字は、確定すると無くなる。その前の操作まで、一度に戻さない
    if (!isBlank) useCanvasStore.getState().undo()
  },
}

export const redoCommand: Command = {
  isContinuous: true,
  isEnabled: ({ canvas, state }) => getInputSteps(canvas).redo || state.canRedo(),
  run: ({ canvas, state }) => {
    if (stepInput(canvas, 'redo')) return
    state.commitEdits()
    useCanvasStore.getState().redo()
  },
}
