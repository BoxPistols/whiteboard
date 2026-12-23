import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HistoryButtons from '@/components/board/HistoryButtons'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const undoButton = () => screen.getByRole('button', { name: '元に戻す' })
const setHistory = (length: number, historyIndex: number) =>
  act(async () => useCanvasStore.setState({ history: Array(length).fill({}), historyIndex }))

let canvas: fabric.Canvas

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 800, height: 600 })
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], history: [], historyIndex: -1 })
})
afterEach(() => act(() => useCanvasStore.setState({ fabricCanvas: null, history: [] })))

describe('元に戻す・やり直すのボタン', () => {
  it('戻すものが無くなっても、キーで押していたボタンからフォーカスが外れない', async () => {
    render(<HistoryButtons />)
    await setHistory(2, 1)
    expect(undoButton()).not.toHaveAttribute('aria-disabled')
    act(() => undoButton().focus())

    await setHistory(2, 0)
    expect(undoButton()).toHaveAttribute('aria-disabled', 'true')
    expect(undoButton()).toHaveFocus()
    const { historyIndex } = useCanvasStore.getState()
    await userEvent.keyboard('{Enter}')
    expect(useCanvasStore.getState().historyIndex).toBe(historyIndex)
  })

  it('置いただけの文字を書いている間は、キーと同じく、ボタンでも戻せる', async () => {
    render(<HistoryButtons />)
    expect(undoButton()).toHaveAttribute('aria-disabled', 'true')
    const text = new fabric.IText('', { data: { id: 'text' } })
    await act(async () => {
      canvas.add(text)
      canvas.setActiveObject(text)
      text.enterEditing()
    })
    expect(undoButton()).not.toHaveAttribute('aria-disabled')
  })
})
