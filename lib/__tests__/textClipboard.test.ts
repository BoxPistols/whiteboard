import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { NOTICE_LABELS } from '../editor/labels'
import { useCanvasStore } from '../store'
import { createTextAt } from '../text/createText'
import { startTextEditing } from '../text/inlineEditor'
import { stepInput, trackInputHistory } from '../text/inputHistory'
import { canUseClipboard, copyWriting, cutWriting, pasteIntoWriting } from '../text/textClipboard'
import { stopTextEditing } from '../text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

const readText = vi.fn<() => Promise<string>>()
const writeText = vi.fn<(text: string) => Promise<void>>()
const setClipboard = (value: unknown) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value })
const noticeText = () => useCanvasStore.getState().notice?.text

let canvas: fabric.Canvas
let text: fabric.Textbox

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  canvas.requestRenderAll = () => canvas
  readText.mockReset().mockResolvedValue('貼った文')
  writeText.mockReset().mockResolvedValue(undefined)
  setClipboard({ readText, writeText })
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], openGroupIds: [], notice: null })
  text = createTextAt({ x: 100, y: 100 }, { text: 'あいう' })
  useCanvasStore.getState().insertObjects([text])
  startTextEditing(canvas, text)
  trackInputHistory(canvas, text)
})
afterEach(() => {
  stopTextEditing(canvas)
  setClipboard(undefined)
  useCanvasStore.setState({ fabricCanvas: null, notice: null })
})

const select = (start: number, end: number) => {
  text.setSelectionStart(start)
  text.setSelectionEnd(end)
}

describe('書いている文字への貼り付け', () => {
  it('カーソルの位置に入れて、書き続けられる', async () => {
    select(1, 1)
    await pasteIntoWriting(canvas)
    expect(text.text).toBe('あ貼った文いう')
    expect(text).toMatchObject({ isEditing: true, selectionStart: 5, selectionEnd: 5 })
    expect(noticeText()).toBeUndefined()
  })

  it('範囲を選んでいれば、置き換える', async () => {
    select(1, 3)
    await pasteIntoWriting(canvas)
    expect(text.text).toBe('あ貼った文')
  })

  it('Windows の改行を含む文でも、入れた文のすぐ後ろから書き続けられる', async () => {
    readText.mockResolvedValue('1行目\r\n2行目')
    select(1, 1)
    await pasteIntoWriting(canvas)
    expect(text.text).toBe('あ1行目\n2行目いう')
    expect(text).toMatchObject({ selectionStart: 8, selectionEnd: 8 })
  })

  it('貼った分だけを取り消せる', async () => {
    select(3, 3)
    await pasteIntoWriting(canvas)
    stepInput(canvas, 'undo')
    expect(text.text).toBe('あいう')
    stepInput(canvas, 'redo')
    expect(text.text).toBe('あいう貼った文')
  })

  it('変換の途中なら、確定してから入れる', async () => {
    const blur = vi.spyOn(text.hiddenTextarea!, 'blur')
    await pasteIntoWriting(canvas)
    expect(blur).not.toHaveBeenCalled()
    text.inCompositionMode = true
    const pasting = pasteIntoWriting(canvas)
    expect(blur).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(text.hiddenTextarea)
    text.inCompositionMode = false
    await pasting
  })

  it('読み取りを断られたときと、文字が無いときは、書いた文を変えずに知らせる', async () => {
    readText.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    await pasteIntoWriting(canvas)
    expect([text.text, noticeText()]).toEqual(['あいう', NOTICE_LABELS.pasteFailed])
    readText.mockResolvedValueOnce('')
    await pasteIntoWriting(canvas)
    expect([text.text, noticeText()]).toEqual(['あいう', NOTICE_LABELS.pasteEmpty])
    expect(text.isEditing).toBe(true)
  })

  it('許可を待つ間に書き終えていたら、入れない', async () => {
    const pasting = pasteIntoWriting(canvas)
    stopTextEditing(canvas)
    await pasting
    expect([text.text, noticeText()]).toEqual(['あいう', undefined])
  })
})

describe('書いている文字のコピー', () => {
  it('選んだ範囲だけをコピーして、知らせる', async () => {
    select(1, 3)
    await copyWriting(canvas)
    expect(writeText).toHaveBeenCalledWith('いう')
    expect(noticeText()).toBe(NOTICE_LABELS.copied)
    expect(text).toMatchObject({ isEditing: true, selectionStart: 1, selectionEnd: 3 })
  })

  it('できなかったときも知らせる。選んでいなければ何もしない', async () => {
    select(1, 1)
    await copyWriting(canvas)
    expect(writeText).not.toHaveBeenCalled()
    writeText.mockRejectedValueOnce(new Error())
    select(0, 1)
    await copyWriting(canvas)
    expect(noticeText()).toBe(NOTICE_LABELS.copyFailed)
  })
})

describe('書いている文字の切り取り', () => {
  it('選んだ範囲だけを切り取り、取り消せる', async () => {
    select(1, 2)
    await cutWriting(canvas)
    expect(writeText).toHaveBeenCalledWith('い')
    expect(text).toMatchObject({ text: 'あう', isEditing: true, selectionStart: 1 })
    stepInput(canvas, 'undo')
    expect(text.text).toBe('あいう')
  })

  it('クリップボードに入らなかった文字は、消さずに知らせる', async () => {
    writeText.mockRejectedValueOnce(new Error())
    select(0, 3)
    await cutWriting(canvas)
    expect([text.text, noticeText()]).toEqual(['あいう', NOTICE_LABELS.copyFailed])
  })

  it('待つ間に選び直していたら、消さない', async () => {
    select(0, 1)
    const cutting = cutWriting(canvas)
    select(2, 3)
    await cutting
    expect(text.text).toBe('あいう')
  })
})

it('クリップボードの機能が無いブラウザを見分ける', () => {
  expect(canUseClipboard()).toBe(true)
  setClipboard(undefined)
  expect(canUseClipboard()).toBe(false)
})
