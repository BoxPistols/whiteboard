import type { fabric } from 'fabric'
import { getNodeKey } from '../components/nodePaths'
import { selectedObjectsOf } from '../editor/objectProps'
import { useCanvasStore } from '../store'
import { listTextNodes } from '../text/bold'
import { getTextSession } from '../text/inlineEditor'
import { readTextStyle } from '../text/textStyle'
import { getActiveEditor } from '../text/writing'
import type { Command } from './commandTypes'

// 太さを変える文字。書いている間は、その文字だけにする
const getTextNodes = (canvas: fabric.Canvas): fabric.Object[] => {
  const editor = getActiveEditor(canvas)
  if (editor) return [getTextSession(canvas)?.node ?? editor]
  const active = canvas.getActiveObject()
  return active ? selectedObjectsOf(active).flatMap(listTextNodes) : []
}

// 太字にする・戻す。混ざっているときは、まずすべてを太字にそろえる
export const toggleBoldCommand: Command = {
  // 書いている途中でも、入力を続けられるようにする
  isContinuous: true,
  isEnabled: ({ canvas }) => getTextNodes(canvas).length > 0,
  run: ({ canvas, state }) => {
    const bold = !getTextNodes(canvas).every((node) => readTextStyle(node)?.bold)
    const { node, owner } = getTextSession(canvas) ?? {}
    // 部品の中の文字を書いている間は、置いた先での変更として、その文字だけを変える
    const nodeKey = node && owner && node !== owner ? getNodeKey(owner, node) : null
    if (nodeKey) {
      state.setInstanceOverride(nodeKey, { bold }, owner?.data?.id)
      return
    }
    // 直前の操作とは、別々に取り消せるようにする
    if (!getActiveEditor(canvas)) state.commitEdits()
    useCanvasStore.getState().updateObjectProperty('bold', bold)
  },
}
