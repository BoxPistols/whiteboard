import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useInlineText } from '@/hooks/canvas/useInlineText'
import { runCommand } from '@/lib/commands/commands'
import { selectObjects } from '@/lib/editor/objectGraph'
import { setLabel } from '@/lib/label/shapeLabel'
import { DARK_CANVAS_BG, LIGHT_CANVAS_BG } from '@/lib/slices/themeSlice'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { readTextStyle } from '@/lib/text/textStyle'
import { getActiveEditor } from '@/lib/text/writing'
import { createEmptyTokensData } from '@/lib/tokens/tokenConstants'
import { setupCanvasContext } from '@/tests/canvasContext'

const RUN_GAP_MS = 1000

const store = () => useCanvasStore.getState()
const styleOf = (obj: fabric.Object) => readTextStyle(obj)

let canvas: fabric.Canvas

const type = (text: string) => {
  const input = getActiveEditor(canvas)!.hiddenTextarea!
  input.dispatchEvent(new Event('beforeinput'))
  input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end')
  input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: text }))
  vi.advanceTimersByTime(RUN_GAP_MS)
}
const change = (...args: Parameters<ReturnType<typeof store>['updateObjectProperty']>) => {
  store().updateObjectProperty(...args)
  vi.advanceTimersByTime(RUN_GAP_MS)
}

const writeText = () => {
  const text = createTextAt({ x: 100, y: 100 })
  store().insertObjects([text])
  startTextEditing(canvas, text)
  return text
}
const writeShape = () => {
  const data = { id: 'shape' }
  const shape = new fabric.Rect({ width: 200, height: 40, fill: '#ffffff', strokeWidth: 0, data })
  store().insertObjects([shape])
  startTextEditing(canvas, shape)
  return shape
}

setupCanvasContext()
beforeEach(() => {
  vi.useFakeTimers()
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  useCanvasStore.setState({
    fabricCanvas: canvas,
    theme: 'light',
    canvasBackground: LIGHT_CANVAS_BG,
    layers: [],
    components: [],
    openGroupIds: [],
    tokensData: createEmptyTokensData(),
    history: [],
    historyIndex: -1,
    isUndoRedoAction: false,
  })
  renderHook(() => useInlineText(canvas))
})
afterEach(() => {
  store().clearHistory()
  store().setStyleDefaults({ bold: false, fontSize: 20, textFill: '' })
  useCanvasStore.setState({ fabricCanvas: null })
  vi.useRealTimers()
})

describe('書いている途中に書式を変えた後の「元に戻す」', () => {
  it.each([
    ['文字だけの要素', writeText],
    ['図形の中の文字', writeShape],
  ])('%s: 書式だけを戻し、書いた文字は残す', (_, write) => {
    const target = write()
    type('見出し')
    change('bold', true)
    change('fontSize', 40)
    runCommand('undo')
    expect(styleOf(target)).toMatchObject({ text: '見出し', bold: true })
    expect(styleOf(target)?.fontSize).not.toBe(40)
    runCommand('undo')
    expect(styleOf(target)).toMatchObject({ text: '見出し', bold: false })
    runCommand('redo')
    runCommand('redo')
    expect(styleOf(target)).toMatchObject({ text: '見出し', bold: true, fontSize: 40 })
    expect(getActiveEditor(canvas)).toMatchObject({ fontWeight: 'bold', fontSize: 40 })
  })

  it('打った順と変えた順のとおりに、1つずつ戻る', () => {
    const text = writeText()
    type('前')
    change('bold', true)
    type('後')
    runCommand('undo')
    expect(styleOf(text)).toMatchObject({ text: '前', bold: true })
    runCommand('undo')
    expect(styleOf(text)).toMatchObject({ text: '前', bold: false })
    runCommand('undo')
    expect(styleOf(text)).toMatchObject({ text: '', bold: false })
  })

  it('書式を戻しても、カーソルは動かさない', () => {
    writeText()
    type('見出し')
    change('bold', true)
    const editor = getActiveEditor(canvas)!
    editor.setSelectionStart(1)
    editor.setSelectionEnd(1)
    runCommand('undo')
    expect([editor.selectionStart, editor.selectionEnd]).toEqual([1, 1])
  })

  it('色を選びながら続けて変えた分は、1回で戻る', () => {
    const text = writeText()
    type('文')
    ;['#110000', '#220000', '#330000'].forEach((color) =>
      store().updateObjectProperty('textFill', color)
    )
    expect(text.fill).toBe('#330000')
    runCommand('undo')
    expect(styleOf(text)).toMatchObject({ text: '文', textFill: '#000000' })
  })

  it('自動で決めていた色は、自動に戻る', () => {
    const shape = writeShape()
    type('文')
    change('textFill', '#ff0000')
    runCommand('undo')
    expect(shape.data?.label?.fill).toBeUndefined()
  })

  it('トークンに合わせていた大きさは、トークンにつなぎ直す', () => {
    const text = writeText()
    type('文')
    text.data = { ...text.data, tokenRefs: { fontSize: 'token-a' } }
    canvas.fire('object:modified', { target: text })
    vi.advanceTimersByTime(RUN_GAP_MS)
    change('fontSize', 40)
    expect(text.data?.tokenRefs?.fontSize).toBeUndefined()
    runCommand('undo')
    expect(text.data?.tokenRefs?.fontSize).toBe('token-a')
  })

  it('間に明暗を切り替えていたら、読めなくならないよう、色は戻さない', () => {
    const text = writeText()
    type('文')
    useCanvasStore.setState({ theme: 'dark', canvasBackground: DARK_CANVAS_BG })
    text.set({ fill: '#ffffff' })
    change('bold', true)
    runCommand('undo')
    expect(styleOf(text)).toMatchObject({ text: '文', bold: false, textFill: '#ffffff' })
  })

  it('大きくして伸びた図形の高さも戻る', () => {
    const shape = writeShape()
    type('文')
    const { height } = shape
    change('fontSize', 80)
    expect(shape.height).toBeGreaterThan(height!)
    runCommand('undo')
    expect(shape.height).toBe(height)
  })
})

it('部品の中の文字でも、太字だけを戻せる', async () => {
  vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
  const shape = new fabric.Rect({ width: 200, height: 80, strokeWidth: 0, data: { id: 'a' } })
  setLabel(shape, { text: '送る' })
  store().insertObjects([shape])
  selectObjects(canvas, [shape])
  await store().createComponentFromSelection()
  const instance = canvas.getObjects()[0] as fabric.Group
  const [node] = instance.getObjects()
  startTextEditing(canvas, node, { instance, isSelectAll: false })
  runCommand('toggleBold')
  vi.advanceTimersByTime(RUN_GAP_MS)
  expect(styleOf(node)?.bold).toBe(true)
  runCommand('undo')
  expect(styleOf(node)).toMatchObject({ text: '送る', bold: false })
  expect(getActiveEditor(canvas)?.fontWeight).toBe('normal')
  // 後で元の部品を太字にしたときに、置いた先にも届く
  expect(instance.data?.overrides).toBeUndefined()
})
