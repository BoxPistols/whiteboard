import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useFrames } from '@/hooks/canvas/useFrames'
import { resizeObjectTo } from '@/lib/geometry/resize'
import { useCanvasStore } from '@/lib/store'
import { setupComponentBoard } from '@/tests/componentBoard'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const board = setupComponentBoard()

it('つないだ線を押した後に、別の要素の大きさを変えても、並ぶ順は変わらない', () => {
  const ids = ['a', 'b', 'c']
  ids.forEach((id, i) => board.shape(id, { left: 40 + i * 120, top: 40, width: 80, height: 60 }))
  const frame = board.frame('frame', { left: 0, top: 0, width: 900, height: 300 })
  board.select('frame')
  const layout = { direction: 'row', gap: 16, padding: 24, align: 'center' } as const
  useCanvasStore.getState().setFrameLayout(layout)
  board.canvas.discardActiveObject()
  renderHook(() => useFrames(board.canvas))

  const line = new fabric.Line([0, 0, 10, 10], { data: { id: 'l', connect: { end: { id: 'x' } } } })
  board.canvas.fire('before:transform', { transform: { target: line, action: 'end' } })
  resizeObjectTo(board.find('a'), { width: 420 })
  board.canvas.fire('object:modified', { target: board.find('a') })
  expect(frame.data?.layoutOrder).toEqual(ids)
})
