import type { fabric } from 'fabric'
import { cancelPointerAction, isPointerActionActive } from '../canvas/pointerAction'
import type { HistorySnapshot } from '../slices/historySlice'
import { useCanvasStore } from '../store'
import { getEditingOwner } from '../text/editingOwner'
import { applyLatestInput, getInputSteps, stepInput } from '../text/inputHistory'
import { getActiveEditor } from '../text/writing'
import type { Command } from './commandTypes'

// 置いただけで、まだ何も書いていない文字か
const isWritingBlank = (canvas: fabric.Canvas): boolean => {
  const editor = getActiveEditor(canvas)
  return !!editor && !getEditingOwner(editor) && !editor.text?.trim()
}

// いまの状態として記録してあるもの
const getRecorded = (): HistorySnapshot | undefined => {
  const { history, historyIndex } = useCanvasStore.getState()
  return history[historyIndex]
}

// まだ記録していない要素（置いてすぐの付箋など）に書いているか
const isWritingUnrecorded = (canvas: fabric.Canvas): boolean => {
  const editor = getActiveEditor(canvas)
  const owner = editor && (getEditingOwner(editor) ?? editor)
  return !!owner && !getRecorded()?.layers.some((l) => l.objectId === owner.data?.id)
}

// 書いている途中は、入力を続けたまま、打った分を戻す。
// 打った分を戻し終えたら、書いている文字を確定して、ボードの操作を戻す
export const undoCommand: Command = {
  isContinuous: true,
  isEnabled: ({ canvas, state }) =>
    isPointerActionActive(canvas) ||
    getInputSteps(canvas).undo ||
    isWritingBlank(canvas) ||
    state.canUndo(),
  run: ({ canvas, state }) => {
    // 線の始点だけを置いているときは、その始点を取りやめる。その前に描いたものまでは戻さない
    if (isPointerActionActive(canvas)) {
      cancelPointerAction(canvas)
      return
    }
    if (stepInput(canvas, 'undo')) return
    const isBlank = isWritingBlank(canvas)
    // 打った分を戻し終えて、さらに戻すときも、打った文をやり直せるように、書いた後の状態を記録しておく。
    if (getInputSteps(canvas).redo) {
      // 置いたことと書いたことは、別の回にする。ほかの変更は、書き始める前の操作で記録してある
      if (!isBlank && isWritingUnrecorded(canvas)) state.flushHistory()
      const before = getRecorded()
      applyLatestInput(canvas)
      state.commitEdits()
      if (getRecorded() !== before) useCanvasStore.getState().undo()
      if (!isBlank) useCanvasStore.getState().undo()
      return
    }
    state.commitEdits()
    // 置いただけの文字は、確定すると無くなる。その前の操作まで、一度に戻さない
    if (!isBlank) useCanvasStore.getState().undo()
  },
}

export const redoCommand: Command = {
  isContinuous: true,
  isEnabled: ({ canvas, state }) => getInputSteps(canvas).redo || state.canRedo(),
  run: ({ canvas, state }) => {
    if (isPointerActionActive(canvas)) cancelPointerAction(canvas)
    if (stepInput(canvas, 'redo')) return
    state.commitEdits()
    useCanvasStore.getState().redo()
  },
}
