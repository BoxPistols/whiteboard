import { fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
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
