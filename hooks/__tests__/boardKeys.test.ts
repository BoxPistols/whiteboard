import { fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { mockFocusVisible } from '@/tests/focusVisible'
import { useKeyboardShortcuts } from '../useKeyboardShortcuts'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 0, textFill: '', stickyColor: '' },
  theme: 'light',
}

let canvas: fabric.Canvas

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 960, height: 900 })
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], selectedTool: 'select' })
  renderHook(() => useKeyboardShortcuts())
})
afterEach(() => {
  useCanvasStore.setState({ fabricCanvas: null })
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

const addShape = (left: number) => {
  const obj = createBoxShape('rectangle', { left, top: 100, width: 100, height: 100 }, STYLE)
  useCanvasStore.getState().insertObjects([obj])
  return obj
}
// ブラウザの動きを止めたら true
const press = (key: string, target: Element = document.body) =>
  !fireEvent.keyDown(target, { key, metaKey: true })

describe('Mac のブラウザで「戻る・進む」になるキー', () => {
  it('⌘← と ⌘→ は、ブラウザに渡さず、要素も動かさない', () => {
    const obj = addShape(100)
    expect(press('ArrowLeft')).toBe(true)
    expect(press('ArrowRight')).toBe(true)
    expect(obj.left).toBe(100)
  })

  it('⌘[ と ⌘] は重なり順を1つ変える。何も選んでいなくても、ブラウザには渡さない', () => {
    const [a, b, c] = [100, 150, 200].map(addShape)
    canvas.setActiveObject(a)
    expect(press(']')).toBe(true)
    expect(canvas.getObjects()).toEqual([b, a, c])
    expect(press('[')).toBe(true)
    expect(canvas.getObjects()).toEqual([a, b, c])
    canvas.discardActiveObject()
    expect(press('[')).toBe(true)
  })

  it('欄に打っている間の ⌘← は、カーソルを動かせるようにそのまま通す', () => {
    const field = document.body.appendChild(document.createElement('input'))
    expect(press('ArrowLeft', field)).toBe(false)
  })
})

describe('画面を覆う表示が出ている間のキー', () => {
  afterEach(() => {
    useCanvasStore.setState({ showShortcutsModal: false })
  })

  it('⌘← では前のページへ戻らず、欄に打っている間はカーソルを動かせる', () => {
    useCanvasStore.setState({ showShortcutsModal: true })
    expect(press('ArrowLeft')).toBe(true)
    const field = document.body.appendChild(document.createElement('input'))
    expect(press('ArrowLeft', field)).toBe(false)
  })
})

describe('パネルの中にフォーカスがあるときのキー', () => {
  const addRow = (role?: string) => {
    const panel = document.body.appendChild(document.createElement('aside'))
    const row = panel.appendChild(document.createElement('button'))
    if (role) row.setAttribute('role', role)
    row.focus()
    return row
  }

  it('Delete や矢印キーで、ボードで選んでいる要素を消したり動かしたりしない', () => {
    mockFocusVisible(true)
    const obj = addShape(100)
    const row = addRow()
    fireEvent.keyDown(row, { key: 'Delete' })
    fireEvent.keyDown(row, { key: 'ArrowRight' })
    expect(canvas.getObjects()).toEqual([obj])
    expect(obj.left).toBe(100)
  })

  it('パネルから開いた小窓の中でも、ボードの要素には効かない', () => {
    mockFocusVisible(true)
    const obj = addShape(100)
    const popover = document.body.appendChild(document.createElement('div'))
    popover.setAttribute(FLOATING_ATTRIBUTE, '')
    const button = popover.appendChild(document.createElement('button'))
    button.focus()
    fireEvent.keyDown(button, { key: 'Delete' })
    fireEvent.keyDown(button, { key: 'ArrowDown' })
    expect(canvas.getObjects()).toEqual([obj])
    expect(obj.top).toBe(100)
  })

  it('レイヤーの行の上では、Delete で消せる', () => {
    mockFocusVisible(true)
    addShape(100)
    fireEvent.keyDown(addRow('treeitem'), { key: 'Delete' })
    expect(canvas.getObjects()).toEqual([])
  })

  it('マウスで触っただけなら、Delete はボードに効く', () => {
    mockFocusVisible(false)
    addShape(100)
    fireEvent.keyDown(addRow(), { key: 'Delete' })
    expect(canvas.getObjects()).toEqual([])
  })
})

describe('ボタンにフォーカスがあるときのキー', () => {
  const focusButton = (isByKey: boolean) => {
    mockFocusVisible(isByKey)
    const button = document.body.appendChild(document.createElement('button'))
    button.focus()
    return button
  }
  // フォーカスのある所で押す
  const type = (key: string) => fireEvent.keyDown(document.activeElement!, { key })

  it('道具のキーを押すとボードへ戻り、続けて Enter で置ける', () => {
    focusButton(true)
    type('o')
    expect(document.body).toHaveFocus()
    type('Enter')
    expect(canvas.getObjects().map((o) => o.type)).toEqual(['ellipse'])
  })

  it('Esc は、選択を残したままボードへ戻る。もう一度押すと選択が外れる', () => {
    const obj = addShape(100)
    canvas.setActiveObject(obj)
    focusButton(true)
    type('Escape')
    expect(document.body).toHaveFocus()
    expect(canvas.getActiveObject()).toBe(obj)
    type('Escape')
    expect(canvas.getActiveObject()).toBeNull()
  })

  it('マウスで触っただけのときの Esc は、1回で選択を外す', () => {
    canvas.setActiveObject(addShape(100))
    focusButton(false)
    type('Escape')
    expect(canvas.getActiveObject()).toBeNull()
  })
})
