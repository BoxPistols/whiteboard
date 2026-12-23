import type { fabric } from 'fabric'
import { getEditingOwner } from './editingOwner'
import { startTextEditing } from './inlineEditor'
import { getActiveEditor } from './writing'

// 文字を書いている要素と、文の中での位置
export interface WritingPlace {
  id: string
  start: number
  end: number
}

export const readWritingPlace = (canvas: fabric.Canvas): WritingPlace | null => {
  const editor = getActiveEditor(canvas)
  const id = (getEditingOwner(editor) ?? editor)?.data?.id
  if (!editor || !id) return null
  return { id, start: editor.selectionStart ?? 0, end: editor.selectionEnd ?? 0 }
}

// ボードを読み直した後も、同じ所から書き続けられるようにする。
// 終わったままだと、続けて打った文字がショートカットとして働いてしまう
export const resumeWriting = (canvas: fabric.Canvas, { id, start, end }: WritingPlace): void => {
  const obj = canvas.getObjects().find((o) => o.data?.id === id)
  if (!obj || !startTextEditing(canvas, obj, { isSelectAll: false })) return
  const editor = getActiveEditor(canvas)
  editor?.setSelectionStart(start)
  editor?.setSelectionEnd(end)
}
