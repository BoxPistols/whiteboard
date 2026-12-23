import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useCanvasTheme } from '@/hooks/canvas/useCanvasTheme'
import { chosenColorData } from '@/lib/editor/chosenColor'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const LIGHT = '#ffffff'
const DARK = '#222222'
const INK = '#1b4c94'

const store = () => useCanvasStore.getState()
const setBoard = (canvasBackground: string) => useCanvasStore.setState({ canvasBackground })

let canvas: fabric.Canvas

const strokeOf = (id: string) => canvas.getObjects().find((o) => o.data?.id === id)?.stroke

const addLine = (id: string, left: number) => {
  const line = new fabric.Rect({ left, top: 0, width: 80, height: 40, fill: '', stroke: INK })
  line.data = { id, ...chosenColorData('stroke', INK, 'light') }
  store().insertObjects([line])
}

const travel = async (go: 'undo' | 'redo') => {
  const before = store().historyIndex
  store()[go]()
  await vi.waitFor(() => {
    expect(store().historyIndex).not.toBe(before)
    expect(store().isUndoRedoAction).toBe(false)
  })
}

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  setBoard(LIGHT)
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], openGroupIds: [] })
  store().clearHistory()
  store().saveHistory()
  renderHook(() => useCanvasTheme(canvas))
})
afterEach(() => {
  store().clearHistory()
  setBoard('')
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('ボードの明るさを変えたとき', () => {
  it('色が決め直されても、取り消しの回数は増えない', () => {
    addLine('a', 0)
    const { length } = store().history
    setBoard(DARK)
    expect(strokeOf('a')).not.toBe(INK)
    // 文字を書き始めて、何も変えずに終えたときと同じ
    store().saveHistory()
    expect(store().history).toHaveLength(length)
  })

  it('切り替える前まで取り消した後も、やり直せる', async () => {
    addLine('a', 0)
    addLine('b', 200)
    setBoard(DARK)
    const stroke = strokeOf('a')
    await travel('undo')
    expect(strokeOf('a')).toBe(stroke)
    store().saveHistory()
    expect(store().canRedo()).toBe(true)
    await travel('redo')
    expect(strokeOf('b')).toBe(stroke)
  })
})
