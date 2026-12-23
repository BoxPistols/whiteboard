import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useSelectionAnchor } from '@/hooks/canvas/useSelectionAnchor'
import { useSelectionSync } from '@/hooks/canvas/useSelectionSync'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import type { SceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 0, textFill: '', stickyColor: '' },
  theme: 'light',
}

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const undo = () =>
  act(async () => {
    const before = store().historyIndex
    store().undo()
    await vi.waitFor(() => {
      expect(store().historyIndex).not.toBe(before)
      expect(store().isUndoRedoAction).toBe(false)
    })
    canvas.renderAll()
  })

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), {
    width: 800,
    height: 600,
    renderOnAddRemove: false,
  })
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], openGroupIds: [] })
  store().clearHistory()
  store().saveHistory()
  renderHook(() => useSelectionSync(canvas))
  const shape = createBoxShape('rectangle', { left: 100, top: 100, width: 100, height: 100 }, STYLE)
  shape.data = { ...shape.data, id: 'shape' }
  act(() => {
    store().insertObjects([shape])
    shape.set({ width: 200 })
    store().saveHistory()
  })
})
afterEach(() => {
  act(() => useCanvasStore.setState({ fabricCanvas: null, layers: [] }))
  store().clearHistory()
  canvas.dispose()
})

describe('取り消しの途中の表示', () => {
  it('同じものを選び直すときは、選んでいるものが無くなったことにしない', async () => {
    const seen: unknown[] = []
    const unsubscribe = useCanvasStore.subscribe((s) => {
      seen.push(s.selectedObjectId, !!s.selectedObjectProps)
    })
    await undo()
    unsubscribe()
    expect(new Set(seen)).toEqual(new Set(['shape', true]))
    expect(store().selectedObjectProps?.width).toBe(100)
  })

  it('選んでいたものが無くなったら、何も選んでいないことにする', async () => {
    await undo()
    await undo()
    expect(canvas.getObjects()).toHaveLength(0)
    expect(store().selectedObjectId).toBeNull()
    expect(store().selectedObjectProps).toBeNull()
  })

  it('選んだもののそばの操作バーも、消さずに合わせ直す', async () => {
    const onChange = vi.fn<(box: SceneBox | null) => void>()
    renderHook(() => useSelectionAnchor(canvas, onChange))
    act(() => canvas.renderAll())
    await undo()
    expect(onChange.mock.calls.map(([box]) => box?.width)).toEqual([200, 100])
    await undo()
    expect(onChange).toHaveBeenLastCalledWith(null)
  })
})
