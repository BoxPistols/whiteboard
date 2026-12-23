import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { findNode, getNodeKey } from '../components/nodePaths'
import { useCanvasStore } from '../store'
import { getEditingOwner } from './editingOwner'
import { getTextSession, startTextEditing } from './inlineEditor'
import { getActiveEditor } from './writing'

// 文字を書いている要素と、文の中での位置
export interface WritingPosition {
  id: string
  // 部品の中の文字を書いているとき、部品の中での指し方
  nodeKey: string | null
  // 置いたばかりなどで、まだ何も書いていない文字とそのレイヤー。
  // ページを読み込むときに取り除かれるため（lib/editor/pageContent.ts）、置き直せるように控える
  blank: { text: fabric.Object; layer: Layer } | null
  start: number
  end: number
}

export const readWritingPlace = (canvas: fabric.Canvas): WritingPosition | null => {
  const editor = getActiveEditor(canvas)
  const owner = getEditingOwner(editor)
  const id = (owner ?? editor)?.data?.id
  if (!editor || !id) return null
  const node = getTextSession(canvas)?.node
  const layer = useCanvasStore.getState().layers.find((l) => l.objectId === id)
  const isBlank = !owner && !editor.text?.trim()
  return {
    id,
    nodeKey: owner && node && node !== owner ? getNodeKey(owner, node) : null,
    blank: isBlank && layer ? { text: editor, layer } : null,
    start: editor.selectionStart ?? 0,
    end: editor.selectionEnd ?? 0,
  }
}

// 何も書いていない文字を置き直す
const putBlank = (
  canvas: fabric.Canvas,
  { text, layer }: { text: fabric.Object; layer: Layer }
) => {
  const { layers, setLayers, revealObject, syncLayerOrder } = useCanvasStore.getState()
  const hasParent = layers.some((l) => l.id === layer.parentId)
  setLayers([hasParent ? layer : { ...layer, parentId: undefined }, ...layers])
  // グループの中に置いていたら、先にグループを開き、その中に加える
  revealObject(layer.objectId)
  canvas.add(text)
  syncLayerOrder([text])
}

// ボードを読み直した後も、同じ所から書き続けられるようにする。
// 終わったままだと、続けて打った文字がショートカットとして働いてしまう
export const resumeWriting = (
  canvas: fabric.Canvas,
  { id, nodeKey, blank, start, end }: WritingPosition
): void => {
  const isLoaded = useCanvasStore.getState().layers.some((l) => l.objectId === id)
  if (blank && !isLoaded) putBlank(canvas, blank)
  const owner = useCanvasStore.getState().revealObject(id)
  const node = owner && nodeKey ? findNode(owner, nodeKey) : owner
  if (!owner || !node) return
  const instance = node === owner ? undefined : owner
  if (!startTextEditing(canvas, node, { instance, isSelectAll: false })) return
  const editor = getActiveEditor(canvas)
  editor?.setSelectionStart(start)
  editor?.setSelectionEnd(end)
}
