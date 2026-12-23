import type { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'
import { createTextAt } from '../text/createText'
import { readClipboardHtml, toClipboardHtml, toClipboardText } from './clipboardHtml'
import { insertImageFiles, isImageFile } from './images'
import type { ClipboardData as BoardClipboard } from './objectGraph'

// クリップボードに入っていたもの。何が入っていたかで、貼り付け方を変える
export interface ClipboardContent {
  html: string
  text: string
  files: File[]
}

export const writeTransfer = (transfer: DataTransfer, data: BoardClipboard): void => {
  transfer.setData('text/plain', toClipboardText(data))
  transfer.setData('text/html', toClipboardHtml(data))
}

// メニューからのコピー。キー操作と同じく、ほかのアプリや別のタブへも貼り付けられるようにする。
// ブラウザは選択中の文字があるときだけコピーを許すため、見えない入力欄を一時的に選ぶ
export const writeSystemClipboard = (data: BoardClipboard): void => {
  const holder = document.createElement('textarea')
  holder.value = ' '
  holder.style.cssText = 'position:fixed;top:0;opacity:0'
  document.body.append(holder)
  holder.select()
  const handleCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return
    e.preventDefault()
    e.stopImmediatePropagation()
    writeTransfer(e.clipboardData, data)
  }
  document.addEventListener('copy', handleCopy, { capture: true })
  try {
    document.execCommand('copy')
  } finally {
    document.removeEventListener('copy', handleCopy, { capture: true })
    holder.remove()
  }
}

// メニューからの貼り付けで使う。許可されなかったときや、対応していないブラウザでは null
const readSystemClipboard = async (): Promise<ClipboardContent | null> => {
  try {
    const items = await navigator.clipboard.read()
    const content: ClipboardContent = { html: '', text: '', files: [] }
    for (const item of items) {
      for (const type of item.types) {
        const blob = await item.getType(type)
        if (type === 'text/html') content.html = await blob.text()
        else if (type === 'text/plain') content.text = await blob.text()
        else if (type.startsWith('image/')) content.files.push(new File([blob], 'image', { type }))
      }
    }
    return content
  } catch {
    return null
  }
}

// クリップボードの中身をボードに置く。置けるものが無ければ false
export const pasteContent = (
  canvas: fabric.Canvas,
  { html, text, files }: ClipboardContent,
  at: Point2D | null
): boolean => {
  const { clipboard, pasteClipboard, insertObjects } = useCanvasStore.getState()
  const mark = readClipboardHtml(html)
  // 読み取り方によっては目印が消えるため、本文が同じなら控えから貼り付ける
  const isOwn = !!clipboard && !!text && text === toClipboardText(clipboard)
  if (mark && mark.id !== clipboard?.id) {
    if (!mark.data) return false
    void pasteClipboard({ at, data: mark.data })
    return true
  }
  if (mark || isOwn) {
    void pasteClipboard({ at })
    return true
  }
  const images = files.filter(isImageFile)
  if (images.length > 0) {
    void insertImageFiles(images, at)
    return true
  }
  if (text.trim()) {
    insertObjects([createTextAt(at ?? canvas.getVpCenter(), { text: text.trim() })])
    return true
  }
  if (!clipboard) return false
  void pasteClipboard({ at })
  return true
}

export const pasteFromMenu = async (canvas: fabric.Canvas, at: Point2D | null): Promise<void> => {
  const content = await readSystemClipboard()
  if (useCanvasStore.getState().fabricCanvas !== canvas) return
  pasteContent(canvas, content ?? { html: '', text: '', files: [] }, at)
}
