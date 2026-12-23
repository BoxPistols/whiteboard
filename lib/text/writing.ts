import type { fabric } from 'fabric'
import { listen } from '../canvas/events'
import { isTextObject } from './textTypes'

// 入力中の要素（図形などに重ねた入力欄か、文字だけの要素）
export const getActiveEditor = (canvas: fabric.Canvas): fabric.IText | null => {
  const active = canvas.getActiveObject()
  return isTextObject(active) && active.isEditing ? active : null
}

// 書いている文字の入力欄へ、フォーカスを戻す
export const focusEditor = (editor: fabric.IText): void =>
  editor.hiddenTextarea?.focus({ preventScroll: true })

// 入力を終えて、内容を確定する
export const stopTextEditing = (canvas: fabric.Canvas): void => {
  const editor = getActiveEditor(canvas)
  if (!editor) return
  editor.exitEditing()
  // 選択の枠とつまみを、すぐに出す
  canvas.requestRenderAll()
}

// カーソルの位置と選択範囲を控えて、元に戻すための関数を返す
export const holdCaret = (canvas: fabric.Canvas): (() => void) => {
  const editor = getActiveEditor(canvas)
  const { selectionStart = 0, selectionEnd = 0 } = editor ?? {}
  return () => {
    if (!editor?.isEditing) return
    editor.setSelectionStart(selectionStart)
    editor.setSelectionEnd(selectionEnd)
  }
}

// 文字を書き始めたときと、書き終えたときに知らせる。
// 重ねた入力欄や、空のまま終えた文字はボードから取り外して終わり、終了のイベントが届かないため、取り外しでも確かめる
export const listenWriting = (
  canvas: fabric.Canvas,
  onChange: (isWriting: boolean) => void
): (() => void) => {
  let isWriting = !!getActiveEditor(canvas)
  const update = () => {
    const next = !!getActiveEditor(canvas)
    if (next === isWriting) return
    isWriting = next
    onChange(next)
  }
  return listen(canvas, {
    'text:editing:entered': update,
    'text:editing:exited': update,
    'object:removed': update,
  })
}
