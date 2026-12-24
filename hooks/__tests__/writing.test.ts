import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useActionBoundary } from '@/hooks/canvas/useActionBoundary'
import { useInlineText } from '@/hooks/canvas/useInlineText'
import { useIsWriting } from '@/hooks/canvas/useIsWriting'
import { usePageSync } from '@/hooks/canvas/usePageSync'
import { useShapeTools } from '@/hooks/canvas/useShapeTools'
import { useTextTool } from '@/hooks/canvas/useTextTool'
import { useToolMode } from '@/hooks/canvas/useToolMode'
import { useWritingHover } from '@/hooks/canvas/useWritingHover'
import { runCommand } from '@/lib/commands/commands'
import { isInstance } from '@/lib/components/nodePaths'
import { selectObjects } from '@/lib/editor/objectGraph'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { getActiveTarget } from '@/lib/text/editingOwner'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor } from '@/lib/text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  onSavedElsewhere: vi.fn(() => () => undefined),
  keepUnsaved: vi.fn(() => true),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const SETTLED_MS = 1000

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const objectOf = (id: string) => canvas.getObjects().find((o) => o.data?.id === id)!
const ids = () => canvas.getObjects().map((o) => o.data?.id)
const labelOf = (id: string) => objectOf(id).data?.label?.text
const selectedIds = () => {
  const active = canvas.getActiveObject()
  return active ? selectedObjectsOf(active).map((o) => o.data?.id) : []
}
const savedPage = (id: string) => store().pages.find((p) => p.id === id)!.canvasData ?? ''

const addShape = (id: string, left = 0): fabric.Object => {
  const rect = createBoxShape('rectangle', { left, top: 0, width: 100, height: 50 }, STYLE)
  rect.data = { ...rect.data, id }
  store().insertObjects([rect])
  return rect
}

// 文字を打ち込む。書き始めたときに選ばれている文字は、置き換わる
const type = (text: string) => {
  const editor = getActiveEditor(canvas)!
  editor.set({ text })
  editor.fire('changed')
  canvas.fire('text:changed', { target: editor })
}

// 打った文字を、ブラウザと同じ順で入力欄へ入れる
const typeByKeys = (text: string) => {
  const input = getActiveEditor(canvas)!.hiddenTextarea!
  input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText' }))
  input.value = text
  input.setSelectionRange(text.length, text.length)
  input.dispatchEvent(new InputEvent('input', { inputType: 'insertText' }))
}

const redo = async () => {
  runCommand('redo')
  await wait(SETTLED_MS)
}

const undo = async () => {
  runCommand('undo')
  await wait(SETTLED_MS)
}

// マウスで押して離す。押した要素の判定は、fabric に任せる
const press = (x: number, y: number, options: MouseEventInit = {}) => {
  const at = { clientX: x, clientY: y, bubbles: true, ...options }
  const element = canvas.getSelectionElement()
  window.dispatchEvent(new MouseEvent('pointerdown', at))
  element.dispatchEvent(new MouseEvent('mousedown', at))
  document.dispatchEvent(new MouseEvent('mouseup', at))
}

// 同じ所を続けて2回押す
const doublePress = (x: number, y: number) => {
  press(x, y, { detail: 1 })
  press(x, y, { detail: 2 })
  canvas
    .getSelectionElement()
    .dispatchEvent(new MouseEvent('dblclick', { clientX: x, clientY: y, bubbles: true, detail: 2 }))
}

// 四角を2つまとめた部品を作り、その中の要素を返す
const createLabelledInstance = async () => {
  addShape('box')
  store().revealObject('box')
  startTextEditing(canvas, objectOf('box'))
  type('元の文')
  selectObjects(canvas, [objectOf('box'), addShape('other', 200)])
  await store().createComponentFromSelection()
  await wait(SETTLED_MS)
  const instance = canvas.getObjects().find(isInstance) as fabric.Group
  return { instance, node: instance.getObjects().find((o) => !!o.data?.label)! }
}

setupCanvasContext()
beforeEach(async () => {
  vi.useFakeTimers()
  vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  useCanvasStore.setState({
    fabricCanvas: canvas,
    pages: ['page-a', 'page-b'].map((id) => ({ id, name: id, canvasData: null, layers: [] })),
    currentPageId: 'page-a',
    loadedPageId: null,
    pagesInitialized: true,
    selectedTool: 'select',
    layers: [],
    components: [],
    componentEdit: null,
    openGroupIds: [],
    history: [],
    historyIndex: -1,
    isUndoRedoAction: false,
    isToolLocked: false,
  })
  renderHook(() => {
    useActionBoundary(canvas)
    useToolMode(canvas)
    useInlineText(canvas)
    useShapeTools(canvas)
    useTextTool(canvas)
    usePageSync(canvas)
  })
  await wait(SETTLED_MS)
})
afterEach(() => {
  store().clearHistory()
  vi.useRealTimers()
  vi.restoreAllMocks()
  useCanvasStore.setState({ fabricCanvas: null, componentEdit: null, pagesInitialized: false })
})

describe('書いている途中で次の操作をする', () => {
  it('取り消しでは、書いた文字だけが消え、図形は残る', async () => {
    startTextEditing(canvas, addShape('a'))
    type('こんにちは')
    await undo()
    expect(ids()).toEqual(['a'])
    expect(labelOf('a')).toBeFalsy()
  })

  it('書いた分より前まで取り消しても、やり直すと、書いた文が戻る', async () => {
    addShape('box')
    await wait(SETTLED_MS)
    startTextEditing(canvas, objectOf('box'))
    typeByKeys('大事な文')
    expect(labelOf('box')).toBe('大事な文')
    await undo()
    await undo()
    await undo()
    expect(ids()).toEqual([])
    await redo()
    await redo()
    expect(labelOf('box')).toBe('大事な文')
  })

  it('記録が上限に達していても、取り消した文が、続けて取り消したときに戻らない', async () => {
    addShape('a')
    await wait(SETTLED_MS)
    const box = objectOf('a')
    for (let i = 0; i < 101; i += 1) {
      box.set({ left: i + 1 })
      store().saveHistory()
    }
    const full = store().history.length
    startTextEditing(canvas, box)
    typeByKeys('書いた文')
    await undo()
    await undo()
    expect(store().history).toHaveLength(full)
    expect(labelOf('a') ?? '').toBe('')
  })

  it('消した後に取り消すと、書いた文字も一緒に戻る', async () => {
    startTextEditing(canvas, addShape('a'))
    type('こんにちは')
    runCommand('delete')
    expect(ids()).toEqual([])
    await undo()
    expect(labelOf('a')).toBe('こんにちは')
  })

  it('別の要素を置いてから取り消しても、書いた文字は残る', async () => {
    startTextEditing(canvas, addShape('a'))
    type('こんにちは')
    addShape('b', 200)
    await undo()
    expect(ids()).toEqual(['a'])
    expect(labelOf('a')).toBe('こんにちは')
  })

  it('ページを切り替えても、書いた文字が元のページに残る', async () => {
    startTextEditing(canvas, addShape('a'))
    type('こんにちは')
    act(() => store().setCurrentPage('page-b'))
    await wait(SETTLED_MS)
    expect(ids()).toEqual([])
    expect(savedPage('page-a')).toContain('こんにちは')
    expect(savedPage('page-b')).not.toContain('こんにちは')
  })

  it('開いているページをもう一度選んでも、書き続けられる', () => {
    startTextEditing(canvas, addShape('a'))
    store().setCurrentPage('page-a')
    expect(getActiveEditor(canvas)).not.toBeNull()
  })

  it('画面を拡大しても、書き続けられる', () => {
    startTextEditing(canvas, addShape('a'))
    runCommand('zoomIn')
    expect(getActiveEditor(canvas)).not.toBeNull()
  })

  it('閉じるときは、書いた文字も保存する', async () => {
    startTextEditing(canvas, addShape('a'))
    type('こんにちは')
    window.dispatchEvent(new Event('pagehide'))
    expect(savedPage('page-a')).toContain('こんにちは')
  })

  it('Shift を押しながら別の要素を押すと、書いていた図形と一緒に選ばれる', () => {
    addShape('b', 200)
    startTextEditing(canvas, addShape('a'))
    type('こんにちは')
    press(250, 25, { shiftKey: true })
    expect(selectedIds().sort()).toEqual(['a', 'b'])
    expect(labelOf('a')).toBe('こんにちは')
  })
})

describe('書いている文字を、続けて押す', () => {
  it.each(['sticky', 'text'] as const)('%s の道具でダブルクリックしても、書ける', async (tool) => {
    store().setSelectedTool(tool)
    doublePress(300, 300)
    await wait(0)
    type('こんにちは')
    store().commitEdits()
    expect(ids()).toHaveLength(1)
    const [placed] = canvas.getObjects()
    expect((placed as fabric.Textbox).text ?? placed.data?.label?.text).toBe('こんにちは')
  })

  it('入力欄や、その持ち主から書き始めても、途中の文字は消えない', () => {
    const shape = addShape('a')
    startTextEditing(canvas, shape)
    type('こんにちは')
    const editor = getActiveEditor(canvas)!
    expect(startTextEditing(canvas, editor)).toBe(true)
    expect(startTextEditing(canvas, shape)).toBe(true)
    expect(getActiveEditor(canvas)).toBe(editor)
    expect(canvas.getObjects()).toContain(editor)
  })

  it('置いたばかりの文字は、すぐそばを押しても消えず、離れた所を押すと消える', () => {
    const text = createTextAt({ x: 300, y: 300 })
    store().insertObjects([text], { record: false })
    startTextEditing(canvas, text)
    press(296, 303)
    expect(getActiveEditor(canvas)).toBe(text)
    press(260, 300)
    expect(getActiveEditor(canvas)).toBeNull()
    expect(ids()).toEqual([])
  })

  it('文字のすぐそばでも、ほかの要素を押したらそちらへ移る', () => {
    addShape('b', 200)
    const text = createTextAt({ x: 303, y: 25 }, { text: 'メモ' })
    store().insertObjects([text])
    startTextEditing(canvas, text)
    press(299, 25)
    expect(getActiveEditor(canvas)).toBeNull()
    expect(selectedIds()).toEqual(['b'])
  })

  it('付箋の道具を固定したまま中を押すと、重ねて置かずに書き続ける', () => {
    store().setSelectedTool('sticky')
    useCanvasStore.setState({ isToolLocked: true })
    press(300, 300)
    type('一枚目')
    press(320, 340)
    expect(getActiveEditor(canvas)).not.toBeNull()
    press(600, 300)
    type('二枚目')
    store().commitEdits()
    expect(canvas.getObjects().map((o) => o.data?.label?.text)).toEqual(['一枚目', '二枚目'])
  })
})

describe('文字の道具で、すでにある文字を押す', () => {
  const FONT_SIZE = 20
  const addText = (x: number, text: string) => {
    const obj = createTextAt({ x, y: 300 }, { text })
    store().insertObjects([obj])
    return obj
  }
  const pressWithTextTool = (x: number, y: number, isLocked = false) => {
    store().setSelectedTool('text', { isLocked })
    press(x, y)
  }

  it('新しく置かずに、押した所から書き足す', () => {
    const text = addText(300, 'あいうえ')
    pressWithTextTool(300 + FONT_SIZE * 2 + 4, 300)
    expect(getActiveEditor(canvas)).toBe(text)
    expect([text.selectionStart, text.selectionEnd]).toEqual([2, 2])
    expect(store().selectedTool).toBe('select')
    expect(canvas.getObjects()).toEqual([text])
  })

  it('横に引いたときは、文字の上からでも新しい文字を置く', () => {
    const text = addText(300, 'あいうえ')
    store().setSelectedTool('text')
    const element = canvas.getSelectionElement()
    const at = (clientX: number) => ({ clientX, clientY: 300, bubbles: true })
    element.dispatchEvent(new MouseEvent('mousedown', at(310)))
    document.dispatchEvent(new MouseEvent('mousemove', at(410)))
    document.dispatchEvent(new MouseEvent('mouseup', at(410)))
    expect(getActiveEditor(canvas)).not.toBe(text)
    expect(getActiveEditor(canvas)?.width).toBe(100)
  })

  it('グループの中に書いた後、外を押すと、グループを閉じて新しい文字を置く', () => {
    selectObjects(canvas, [addText(100, 'あい'), addText(300, 'うえ')])
    store().groupSelection()
    pressWithTextTool(110, 300, true)
    expect(store().openGroupIds).toHaveLength(1)
    expect(getActiveEditor(canvas)?.text).toBe('あい')
    press(600, 500)
    type('そと')
    store().commitEdits()
    expect(store().openGroupIds).toEqual([])
    expect(canvas.getObjects().map((o) => o.type)).toEqual(['group', 'textbox'])
  })

  it('押すと書き足せる文字を、枠で示す', () => {
    renderHook(() => useWritingHover(canvas))
    const text = addText(300, 'あいうえ')
    const hover = (clientX: number, clientY: number) =>
      canvas.getSelectionElement().dispatchEvent(new MouseEvent('mousemove', { clientX, clientY }))
    hover(310, 300)
    expect(store().hoveredObjectId).toBeNull()
    store().setSelectedTool('text')
    hover(310, 300)
    expect(store().hoveredObjectId).toBe(text.data?.id)
    hover(600, 500)
    expect(store().hoveredObjectId).toBeNull()
    hover(310, 300)
    store().setSelectedTool('hand')
    expect(store().hoveredObjectId).toBeNull()
  })
})

describe('空のまま終えた文字', () => {
  const startEmptyText = (): fabric.Textbox => {
    const text = createTextAt({ x: 300, y: 300 })
    store().insertObjects([text], { record: false })
    startTextEditing(canvas, text)
    return text
  }

  it('ボードにもレイヤーにも残らず、書き終えたことになる', () => {
    const { result } = renderHook(() => useIsWriting(canvas))
    act(() => void startEmptyText())
    expect(result.current).toBe(true)
    act(() => store().commitEdits())
    expect(ids()).toEqual([])
    expect(store().layers).toEqual([])
    expect(result.current).toBe(false)
  })

  it('ページを切り替えても、元のページに残らない', async () => {
    const text = startEmptyText()
    act(() => store().setCurrentPage('page-b'))
    await wait(SETTLED_MS)
    expect(savedPage('page-a')).not.toContain(text.data!.id!)
  })

  it('文字を全部消して終えると取り除かれ、取り消すと元の文で戻る', async () => {
    const text = createTextAt({ x: 300, y: 300 }, { text: 'メモ' })
    store().insertObjects([text])
    const { id } = text.data!
    startTextEditing(canvas, text)
    type('')
    store().commitEdits()
    expect(ids()).toEqual([])
    await undo()
    expect((objectOf(id!) as fabric.Textbox).text).toBe('メモ')
  })
})

describe('部品の中の文字を書く', () => {
  it('書き終える前に閉じても、書いた分が残る', async () => {
    const { instance, node } = await createLabelledInstance()
    startTextEditing(canvas, node, { instance })
    type('途中まで')
    await wait(SETTLED_MS)
    expect(savedPage('page-a')).toContain('途中まで')
    expect(getActiveEditor(canvas)).not.toBeNull()
  })

  it('何回書き直しても、1回の取り消しで元の文に戻る', async () => {
    const { instance, node } = await createLabelledInstance()
    startTextEditing(canvas, node, { instance })
    type('あ')
    await wait(SETTLED_MS)
    type('あい')
    await wait(SETTLED_MS)
    store().commitEdits()
    await undo()
    const [restored] = canvas.getObjects().filter(isInstance)
    expect(restored.data?.overrides).toBeUndefined()
  })

  it('書いている途中で取り消し続けても、何も変わらない回は混ざらない', async () => {
    const { instance, node } = await createLabelledInstance()
    startTextEditing(canvas, node, { instance })
    typeByKeys('書き直した文')
    await wait(SETTLED_MS)
    const count = store().history.length
    await undo()
    await undo()
    expect(store().history).toHaveLength(count + 1)
    await redo()
    await redo()
    const [restored] = canvas.getObjects().filter(isInstance)
    expect(JSON.stringify(restored.data?.overrides)).toContain('書き直した文')
  })

  it('書き直して元の文に戻すと、変更した印が付かない', async () => {
    const { instance, node } = await createLabelledInstance()
    startTextEditing(canvas, node, { instance })
    type('別の文')
    type('元の文')
    store().commitEdits()
    const texts = Object.values(instance.data?.overrides ?? {}).map((o) => o.text)
    expect(texts.filter((text) => text !== undefined)).toEqual([])
    expect(getActiveTarget(canvas)).toBe(instance)
  })
})

describe('変更の区切り', () => {
  it('続けて2つの操作をしても、取り消しは1つずつ戻る', async () => {
    const a = addShape('a')
    a.set({ left: 300 })
    canvas.fire('object:modified', { target: a })
    press(700, 500)
    a.set({ top: 300 })
    canvas.fire('object:modified', { target: a })
    await undo()
    expect(objectOf('a')).toMatchObject({ left: 300, top: 0 })
  })

  it('変更した直後から、取り消しを使える', () => {
    const a = addShape('a')
    store().clearHistory()
    store().saveHistory()
    expect(store().canUndo()).toBe(false)
    a.set({ left: 300 })
    canvas.fire('object:modified', { target: a })
    expect(store().canUndo()).toBe(true)
  })
})
