import { renderHook } from '@testing-library/react'
import type { fabric } from 'fabric'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSmartResize } from '@/hooks/canvas/useSmartResize'
import { useCanvasStore } from '@/lib/store'
import { setupComponentBoard } from '@/tests/componentBoard'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

// ハンドルをつかんで、横に sx 倍・縦に sy 倍まで動かして離す
const pull = (target: fabric.Object, corner: string, sx: number, sy: number) => {
  const event = {
    target,
    transform: { target, corner, originX: 'left', originY: 'top', action: 'scale' },
    e: new MouseEvent('mousemove'),
  } as unknown as fabric.IEvent
  const fire = (name: string) => board.canvas.fire(name, event)
  fire('before:transform')
  target.set({ scaleX: sx, scaleY: sy })
  fire('object:scaling')
  fire('object:modified')
}

const placeCard = async () => {
  board.shape('card', { left: 0, top: 0, width: 100, height: 50 })
  await board.create('card')
  renderHook(() => useSmartResize(board.canvas))
  return board.active()
}

afterEach(() => store().setScaleMode(false))

describe('部品のハンドルを動かしたとき', () => {
  it.each([
    ['右の辺なら、幅だけ', 'mr', 2, 1, { width: 200 }],
    ['下の辺なら、高さだけ', 'mb', 1, 2, { height: 100 }],
    ['角なら、両方', 'br', 2, 3, { width: 200, height: 150 }],
  ])('%sを残す', async (_, corner, sx, sy, size) => {
    const placed = await placeCard()
    pull(placed, corner, sx, sy)
    expect(placed.data?.size).toEqual(size)
  })

  it('縦横比を固定していれば、辺を動かしても両方を残す', async () => {
    const placed = await placeCard()
    store().setLockAspect(true)
    pull(placed, 'mr', 2, 1)
    expect(placed.data?.size).toEqual({ width: 200, height: 100 })
  })

  it('線や文字も一緒に拡大したときは、大きさではなく倍率を残す', async () => {
    const placed = await placeCard()
    store().setScaleMode(true)
    pull(placed, 'br', 2, 2)
    expect(placed.data).toMatchObject({ styleScale: 2 })
    expect(placed.data?.size).toBeUndefined()
  })
})
