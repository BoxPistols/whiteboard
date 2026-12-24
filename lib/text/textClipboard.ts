import type { fabric } from 'fabric'
import { NOTICE_LABELS } from '../editor/labels'
import { useCanvasStore } from '../store'
import { focusEditor, getActiveEditor } from './writing'

const PASTE_INPUT = 'insertFromPaste'
const CUT_INPUT = 'deleteByCut'

const notify = (text: string): void => useCanvasStore.getState().showNotice(text)

// 入力欄は改行を \n にそろえるため、先にそろえないと、入れた後のカーソルが改行の数だけ後ろへずれる
const unifyNewlines = (text: string): string => text.replace(/\r\n?/g, '\n')

// 安全な接続（https）でないページと古いブラウザには、クリップボードの機能が無い
export const canUseClipboard = (): boolean => !!navigator.clipboard?.readText

// カーソルの位置に入れる。範囲を選んでいれば置き換える。
// 打ったときと同じイベントを送り、fabric と取り消しの履歴に伝える
const insertText = (
  { hiddenTextarea: input }: fabric.IText,
  text: string,
  inputType: typeof PASTE_INPUT | typeof CUT_INPUT
): void => {
  if (!input) return
  const init = { inputType, data: text }
  input.dispatchEvent(new InputEvent('beforeinput', init))
  input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end')
  input.dispatchEvent(new InputEvent('input', init))
}

const writeClipboard = (text: string): Promise<boolean> =>
  navigator.clipboard.writeText(text).then(
    () => true,
    () => false
  )

// 書いている文字の、選んだ範囲をコピーする
export const copyWriting = async (canvas: fabric.Canvas): Promise<void> => {
  const text = getActiveEditor(canvas)?.getSelectedText()
  if (!text) return
  notify((await writeClipboard(text)) ? NOTICE_LABELS.copied : NOTICE_LABELS.copyFailed)
}

// 書いている文字の、選んだ範囲を切り取る。コピーできなかったときは、文字を消さない
export const cutWriting = async (canvas: fabric.Canvas): Promise<void> => {
  const editor = getActiveEditor(canvas)
  const text = editor?.getSelectedText()
  if (!editor || !text) return
  const isCopied = await writeClipboard(text)
  const isStillSelected = getActiveEditor(canvas) === editor && editor.getSelectedText() === text
  if (!isCopied) notify(NOTICE_LABELS.copyFailed)
  else if (isStillSelected) insertText(editor, '', CUT_INPUT)
}

// 書いている文字に貼り付ける
export const pasteIntoWriting = async (canvas: fabric.Canvas): Promise<void> => {
  const editor = getActiveEditor(canvas)
  if (!editor) return
  // 日本語の変換中なら確定して、その後ろに入れる
  if (editor.inCompositionMode) editor.hiddenTextarea?.blur()
  focusEditor(editor)
  const text = await navigator.clipboard.readText().catch(() => null)
  // 読み取りの許可を待つ間に、書き終えていることがある
  if (getActiveEditor(canvas) !== editor) return
  if (text) insertText(editor, unifyNewlines(text), PASTE_INPUT)
  else notify(text === null ? NOTICE_LABELS.pasteFailed : NOTICE_LABELS.pasteEmpty)
}
