import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import SelectionBar from '@/components/board/SelectionBar'
import { useSelectionSync } from '@/hooks/canvas/useSelectionSync'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { useCanvasStore } from '@/lib/store'
import { named } from '@/tests/buttonName'
import { setupCanvasContext } from '@/tests/canvasContext'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 1, textFill: '', stickyColor: '' },
  theme: 'light',
}

let canvas: fabric.Canvas

function Board() {
  useKeyboardShortcuts()
  useSelectionSync(canvas)
  return <SelectionBar isFloating />
}

const draw = (left: number) =>
  act(() => {
    const obj = createBoxShape('rectangle', { left, top: 100, width: 100, height: 100 }, STYLE)
    useCanvasStore.getState().insertObjects([obj])
    canvas.fire('after:render', { ctx: canvas.getContext() })
  })
const bar = () => screen.getByRole('toolbar', { name: '選択中の要素の操作' })
const button = (name: string) => within(bar()).getByRole('button', { name: named(name) })

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 1200, height: 900 })
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], componentEdit: null })
})
afterEach(() => act(() => useCanvasStore.setState({ fabricCanvas: null })))

describe('SelectionBar（選んだ要素の操作バー）のキー操作', () => {
  it('Alt+F10 で最初のボタンへ移り、←→ で隣のボタンへ移る。端では反対の端へ回る', async () => {
    const user = userEvent.setup()
    render(<Board />)
    draw(100)
    const { left } = canvas.getActiveObject()!

    await user.keyboard('{Alt>}{F10}{/Alt}')
    expect(button('塗りの色')).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(button('線の色')).toHaveFocus()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(button('その他の操作')).toHaveFocus()
    await user.keyboard('{Home}')
    expect(button('塗りの色')).toHaveFocus()
    // 要素は動かない
    expect(canvas.getActiveObject()!.left).toBe(left)
  })

  it('Esc で、選択を残したままボードへ戻る', async () => {
    const user = userEvent.setup()
    render(<Board />)
    draw(100)
    const selected = canvas.getActiveObject()

    await user.keyboard('{Alt>}{F10}{/Alt}{Escape}')
    expect(document.body).toHaveFocus()
    expect(canvas.getActiveObject()).toBe(selected)
    // 次の矢印キーは、また要素を動かす
    await user.keyboard('{ArrowRight}')
    expect(selected!.left).toBe(101)
  })

  it('バーから開いた小窓の中のキーは、バーのボタンを移らない', async () => {
    const user = userEvent.setup()
    render(<Board />)
    draw(100)
    await user.keyboard('{Alt>}{F10}{/Alt}{Enter}')
    const popover = screen.getByRole('dialog', { name: '塗りの色' })
    const inside = within(popover).getAllByRole('button')[0]
    inside.focus()
    await user.keyboard('{ArrowRight}')
    expect(bar()).not.toContainElement(document.activeElement as HTMLElement)
  })

  it('何も選んでいないときは、何も起きない', async () => {
    const user = userEvent.setup()
    render(<Board />)
    await user.keyboard('{Alt>}{F10}{/Alt}')
    expect(document.body).toHaveFocus()
  })
})

describe('SelectionBar が、ほかの操作のじゃまをしない', () => {
  it('Shift を押している間は、下にある要素を押せる', async () => {
    const user = userEvent.setup()
    render(<Board />)
    draw(100)
    await user.keyboard('{Shift>}')
    expect(bar()).toHaveClass('!pointer-events-none')
    await user.keyboard('{/Shift}')
    expect(bar()).not.toHaveClass('!pointer-events-none')
  })

  it('Shift を押してから選んだときも、下にある要素を押せる', async () => {
    const user = userEvent.setup()
    render(<Board />)
    await user.keyboard('{Shift>}')
    draw(100)
    expect(bar()).toHaveClass('!pointer-events-none')
    await user.keyboard('{/Shift}')
    expect(bar()).not.toHaveClass('!pointer-events-none')
  })

  it('フレームの名前を変えている間は出さない', () => {
    render(<Board />)
    draw(100)
    act(() => useCanvasStore.getState().setIsRenamingFrame(true))
    expect(screen.queryByRole('toolbar')).toBeNull()
    act(() => useCanvasStore.getState().setIsRenamingFrame(false))
    expect(bar()).toBeInTheDocument()
  })
})
