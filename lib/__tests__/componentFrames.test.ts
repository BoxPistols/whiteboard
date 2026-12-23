import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
import { canRunCommand, runCommand } from '../commands/commands'
import { getObjectSize } from '../geometry/resize'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

// 四角を2つ入れたフレームを1つ置く
const addFrame = () => {
  board.shape('a', { left: 20, top: 20, width: 50, height: 40 })
  board.shape('b', { left: 100, top: 20, width: 50, height: 40 })
  return board.frame('frame', { left: 0, top: 0, width: 200, height: 100 })
}

describe('フレームを部品にする', () => {
  it('フレームを1つだけ選んでも、中身ごと1つの部品になる', async () => {
    const outer = getObjectSize(addFrame())
    board.select('frame')
    expect(canRunCommand('createComponent')).toBe(true)
    // まとめる相手が無いため、グループにする操作は使えないまま
    expect(canRunCommand('group')).toBe(false)
    runCommand('createComponent')
    await vi.waitFor(() => expect(store().components).toHaveLength(1))
    expect(board.canvas.getObjects()).toHaveLength(1)
    expect(childrenOf(board.active())).toHaveLength(3)
    expect(getObjectSize(board.active())).toEqual(outer)
    expect(store().components[0].name).toBe('部品 1')
  })

  it('利用者が名前を付けたフレームなら、その名前の部品になる', async () => {
    addFrame()
    const layer = store().layers.find((l) => l.objectId === 'frame')!
    store().updateLayerName(layer.id, 'カード')
    expect((await board.create('frame')).name).toBe('カード')
  })
})
