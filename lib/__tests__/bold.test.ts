import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { createSticky } from '@/lib/editor/sticky'
import { selectObjects } from '@/lib/editor/objectGraph'
import { setLabel } from '@/lib/label/shapeLabel'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { readTextStyle } from '@/lib/text/textStyle'
import { getActiveEditor } from '@/lib/text/writing'
import { createEmptyTokensData } from '@/lib/tokens/tokenConstants'
import { setupCanvasContext } from '@/tests/canvasContext'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  migrateToIndexedDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const isBold = (obj: fabric.Object) => !!readTextStyle(obj)?.bold
const childrenOf = (obj: fabric.Object | null) => (obj as fabric.Group).getObjects()

let canvas: fabric.Canvas

const addText = (text: string, left = 0) => {
  const obj = createTextAt({ x: left, y: 0 }, { text })
  store().insertObjects([obj])
  return obj
}

const addShape = (text: string, left = 0) => {
  const obj = new fabric.Rect({ left, top: 100, width: 200, height: 100, data: { id: `r${left}` } })
  if (text) setLabel(obj, { text })
  store().insertObjects([obj])
  return obj
}

setupCanvasContext()
beforeEach(() => {
  vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
  localStorage.clear()
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    components: [],
    componentEdit: null,
    openGroupIds: [],
    tokensData: createEmptyTokensData(),
    history: [],
    historyIndex: -1,
  })
})
afterEach(() => {
  store().clearHistory()
  store().setStyleDefaults({ bold: false })
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('太字の切り替え', () => {
  it('文字・図形・付箋を選んで、太字にしたり戻したりできる', () => {
    const sticky = createSticky({ x: 0, y: 0 }, '#FEF3B5')
    setLabel(sticky, { text: '付箋' })
    store().insertObjects([sticky])
    const objects = [sticky, addText('文字'), addShape('図形')]
    objects.forEach((obj) => {
      selectObjects(canvas, [obj])
      runCommand('toggleBold')
      expect(isBold(obj)).toBe(true)
      runCommand('toggleBold')
      expect(isBold(obj)).toBe(false)
    })
  })

  it('太字と混ざっているときは、まずすべてを太字にそろえる', () => {
    const [a, b] = [addText('太い'), addShape('細い')]
    selectObjects(canvas, [a])
    runCommand('toggleBold')
    selectObjects(canvas, [a, b])
    runCommand('toggleBold')
    expect([a, b].map(isBold)).toEqual([true, true])
    runCommand('toggleBold')
    expect([a, b].map(isBold)).toEqual([false, false])
  })

  it('グループの中の文字も変える', () => {
    selectObjects(canvas, [addText('文字'), addShape('図形')])
    store().groupSelection()
    runCommand('toggleBold')
    expect(childrenOf(canvas.getActiveObject()).map(isBold)).toEqual([true, true])
  })

  it('文字が無いものだけを選んでいるときは、何もしない', () => {
    selectObjects(canvas, [addShape('')])
    expect(canRunCommand('toggleBold')).toBe(false)
    canvas.discardActiveObject()
    expect(canRunCommand('toggleBold')).toBe(false)
  })

  it('直前の操作とは、別々に取り消せる', () => {
    const text = addText('文字')
    canvas.on('object:modified', () => store().scheduleHistory())
    store().saveHistory()
    const before = store().historyIndex
    store().updateObjectProperty('fontSize', 56)
    runCommand('toggleBold')
    store().flushHistory()
    expect(store().historyIndex).toBe(before + 2)
    expect(text).toMatchObject({ fontSize: 56, fontWeight: 'bold' })
  })
})

describe('部品の中の文字', () => {
  const placeComponent = async () => {
    selectObjects(canvas, [addShape('送る'), addText('説明', 300)])
    await store().createComponentFromSelection()
    return canvas.getObjects()[0]
  }

  it('置いた先での変更として、中の文字をすべて変える', async () => {
    const instance = await placeComponent()
    selectObjects(canvas, [instance])
    runCommand('toggleBold')
    expect(childrenOf(instance).map(isBold)).toEqual([true, true])
    expect(Object.values(instance.data?.overrides ?? {})).toEqual([{ bold: true }, { bold: true }])
    // 元の部品は変わらない
    await store().insertInstance(store().components[0].id)
    expect(childrenOf(canvas.getActiveObject()).map(isBold)).toEqual([false, false])
  })

  it('書いている間は、その文字だけを変え、入力欄にも反映する', async () => {
    const instance = await placeComponent()
    const [shape, text] = [...childrenOf(instance)].sort((a) => (a.type === 'rect' ? -1 : 1))
    startTextEditing(canvas, shape, { instance })
    runCommand('toggleBold')
    const editor = getActiveEditor(canvas)
    expect(editor?.fontWeight).toBe('bold')
    expect([shape, text].map(isBold)).toEqual([true, false])
    store().commitEdits()
    startTextEditing(canvas, text, { instance })
    runCommand('toggleBold')
    expect(getActiveEditor(canvas)?.fontWeight).toBe('bold')
    expect([shape, text].map(isBold)).toEqual([true, true])
  })

  it('太くしても、文字の差し替えはそのまま残る', async () => {
    const instance = await placeComponent()
    selectObjects(canvas, [instance])
    const key = childrenOf(instance).find((o) => o.type === 'rect')!.data!.nodeId!
    store().setInstanceOverride(key, { text: '保存' })
    runCommand('toggleBold')
    expect(instance.data?.overrides?.[key]).toEqual({ text: '保存', bold: true })
  })

  it('グループの中に置いた部品の文字も変える', async () => {
    const instance = await placeComponent()
    selectObjects(canvas, [instance, addText('外の文字', 500)])
    store().groupSelection()
    runCommand('toggleBold')
    const inner = childrenOf(canvas.getActiveObject()).find((o) => o.data?.type === 'instance')!
    expect(childrenOf(inner).map(isBold)).toEqual([true, true])
  })
})
