import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { internalsOf } from '@/lib/canvas/internals'
import { runCommand } from '@/lib/commands/commands'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { useSelectionText } from '../canvas/useSelectionText'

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
let shapes: fabric.Object[]

setupCanvasContext()
beforeEach(() => {
  vi.useFakeTimers()
  canvas = new fabric.Canvas(null, { width: 960, height: 900 })
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], selectedTool: 'select' })
  shapes = [0, 200, 400].map((left) =>
    createBoxShape('rectangle', { left, top: 100, width: 100, height: 100 }, STYLE)
  )
  shapes.forEach((shape) => useCanvasStore.getState().insertObjects([shape]))
  canvas.discardActiveObject()
})
afterEach(() => {
  vi.useRealTimers()
  useCanvasStore.setState({ fabricCanvas: null })
})

const setup = () => renderHook(() => useSelectionText(canvas)).result
const nameOf = (obj: fabric.Object) =>
  useCanvasStore.getState().layers.find((l) => l.objectId === obj.data?.id)?.name
const wait = (ms = 150) => act(() => vi.advanceTimersByTime(ms))

describe('選択を読み上げる文', () => {
  it('開いただけでは、何も伝えない', () => {
    const result = setup()
    wait()
    expect(result.current).toBe('')
  })

  it('名前と、Tab で移る順での番号を伝える', () => {
    canvas.setActiveObject(shapes[0])
    const result = setup()
    runCommand('selectNext')
    wait()
    expect(result.current).toBe(`${nameOf(shapes[1])}、3個中2個目`)
  })

  it('複数なら数を、選択が外れたらそのことを伝える', () => {
    const result = setup()
    runCommand('selectAll')
    wait()
    expect(result.current).toBe('3個を選択中')
    runCommand('deselect')
    wait()
    expect(result.current).toBe('選択なし')
  })

  it('続けて変わったときは、最後の1回だけを伝える', () => {
    const result = setup()
    canvas.setActiveObject(shapes[0])
    wait(100)
    canvas.setActiveObject(shapes[2])
    wait(100)
    expect(result.current).toBe('')
    wait(50)
    expect(result.current).toBe(`${nameOf(shapes[2])}、3個中3個目`)
  })

  it('つかんでいる間は伝えず、離してから伝える', () => {
    const result = setup()
    canvas.setActiveObject(shapes[0])
    internalsOf(canvas)._currentTransform = { target: shapes[0] } as never
    wait(1000)
    expect(result.current).toBe('')
    internalsOf(canvas)._currentTransform = null
    canvas.fire('mouse:up')
    wait()
    expect(result.current).toBe(`${nameOf(shapes[0])}、3個中1個目`)
  })
})
