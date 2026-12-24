import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAG_GRIP_ATTRIBUTE } from '@/lib/dom/dragGesture'
import { PAGE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import { createDrag } from '@/tests/drag'
import { mockFocusVisible } from '@/tests/focusVisible'
import PageSwitcher from '../board/PageSwitcher'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const names = () => useCanvasStore.getState().pages.map((p) => p.name)
// いまのページの名前は、小窓を開くボタンにも出ている
const row = (name: string) => within(screen.getByRole('list')).getByText(name).closest('li')!
const button = (name: string, label: string) =>
  within(row(name)).getByRole('button', { name: `${label}: ${name}` })
const renameButton = (name: string) => button(name, PAGE_LABELS.rename)

beforeEach(async () => {
  useCanvasStore.setState({
    pages: ['A', 'B', 'C'].map((name) => ({ id: name, name, canvasData: null, layers: [] })),
    currentPageId: 'A',
  })
  render(<PageSwitcher />)
  await userEvent.click(screen.getByRole('button', { name: `${PAGE_LABELS.switcher}: A` }))
})
afterEach(() => vi.restoreAllMocks())

describe('キーだけでのページの操作', () => {
  beforeEach(() => mockFocusVisible(true))

  it.each([
    ['Enter で決めた後', '{Enter}', 'トップ'],
    ['Esc でやめた後', '{Escape}', 'B'],
  ])('名前を%sは、「名前を変える」のボタンへ戻る', async (_, key, expected) => {
    const user = userEvent.setup()
    act(() => renameButton('B').focus())
    await user.keyboard('{Enter}')
    expect(screen.getByRole('textbox', { name: PAGE_LABELS.rename })).toHaveFocus()
    await user.keyboard(`トップ${key}`)
    expect(names()).toEqual(['A', expected, 'C'])
    expect(renameButton(expected)).toHaveFocus()
  })

  it('消した後は、隣の行へ移る', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    act(() => button('B', PAGE_LABELS.remove).focus())
    await user.keyboard('{Enter}')
    expect(names()).toEqual(['A', 'C'])
    expect(within(row('C')).getAllByRole('button')[0]).toHaveFocus()

    act(() => button('C', PAGE_LABELS.remove).focus())
    await user.keyboard('{Enter}')
    expect(within(row('A')).getAllByRole('button')[0]).toHaveFocus()
  })

  it('行の上で Delete を押すと、ボードの要素ではなく、そのページを消す', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const handleBoardKey = vi.fn((e: KeyboardEvent) => e.defaultPrevented)
    window.addEventListener('keydown', handleBoardKey)
    act(() => renameButton('B').focus())
    await user.keyboard('{Delete}')
    expect(names()).toEqual(['A', 'C'])
    await user.keyboard('{Backspace}')
    expect(names()).toEqual(['A'])
    // 最後の1枚は消せない
    await user.keyboard('{Delete}')
    expect(names()).toEqual(['A'])
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(handleBoardKey.mock.results.map((r) => r.value)).toEqual([true, true, true])
    window.removeEventListener('keydown', handleBoardKey)
  })

  it('消すのをやめたときは、そのボタンに留まる', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    act(() => button('B', PAGE_LABELS.remove).focus())
    await user.keyboard('{Enter}')
    expect(names()).toEqual(['A', 'B', 'C'])
    expect(button('B', PAGE_LABELS.remove)).toHaveFocus()
  })
})

describe('マウスでのページの操作', () => {
  it('名前を変えた後は、続けて押すキーがボードに効くよう、どこにもフォーカスを残さない', async () => {
    const user = userEvent.setup()
    mockFocusVisible(false)
    await user.click(renameButton('B'))
    await user.keyboard('トップ{Enter}')
    expect(names()).toEqual(['A', 'トップ', 'C'])
    expect(document.body).toHaveFocus()
  })

  it('打っている途中でほかの行の「名前を変える」を押すと、打った名前に決まり、そちらを打てる', async () => {
    const user = userEvent.setup()
    await user.click(renameButton('A'))
    await user.keyboard('トップ')
    // 実際のブラウザでは、押した瞬間に欄から離れる
    fireEvent.pointerDown(renameButton('C'))
    await user.click(renameButton('C'))
    expect(names()).toEqual(['トップ', 'B', 'C'])
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(screen.getByDisplayValue('C')).toHaveFocus()
  })
})

describe('続けて2回押して名前を変える', () => {
  const page = (name: string) => within(row(name)).getAllByRole('button')[0]
  const isOpen = () => screen.queryByRole('list') !== null
  const press = (name: string) => {
    fireEvent.pointerDown(page(name))
    fireEvent.click(page(name), { detail: 1 })
  }
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('1回目ですぐに替わり、少し待ってから閉じる', () => {
    press('B')
    expect(useCanvasStore.getState().currentPageId).toBe('B')
    wait(200)
    expect(isOpen()).toBe(true)
    wait(200)
    expect(isOpen()).toBe(false)
  })

  it.each(['A', 'B'])('%s を続けて2回押すと、閉じずに名前を打てる', (name) => {
    press(name)
    wait(200)
    press(name)
    wait(1000)
    expect(screen.getByDisplayValue(name)).toHaveFocus()
  })

  it('続けて別の行を押したときは、そちらへ替わるだけ', () => {
    press('B')
    wait(100)
    press('C')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(useCanvasStore.getState().currentPageId).toBe('C')
    wait(400)
    expect(isOpen()).toBe(false)
  })

  it('キーで選んだときは、すぐに閉じる', () => {
    fireEvent.click(page('B'), { detail: 0 })
    expect(isOpen()).toBe(false)
  })
})

describe('ページの並べ替え', () => {
  const ROW_HEIGHT = 32
  const page = (name: string) => within(row(name)).getAllByRole('button')[0]
  const middleOf = (index: number) => index * ROW_HEIGHT + ROW_HEIGHT / 2
  const mouse = createDrag()
  const start = (name: string) =>
    mouse.press(page(name), { x: 0, y: middleOf(names().indexOf(name)) })
  const move = (y: number) => mouse.move({ x: 0, y })
  const drop = mouse.release
  const marks = () => document.querySelectorAll('li > .bg-accent')

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement
    ) {
      if (this.tagName === 'UL') return new DOMRect(0, 0, 200, names().length * ROW_HEIGHT)
      const rows = [...document.querySelectorAll('li')]
      return new DOMRect(0, rows.indexOf(this as HTMLLIElement) * ROW_HEIGHT, 200, ROW_HEIGHT)
    })
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('行を引いて離すと、線を出した所へ入り、ページは替わらない', async () => {
    start('A')
    await move(middleOf(2) - 4)
    expect(marks()).toHaveLength(1)
    drop()
    expect(names()).toEqual(['B', 'A', 'C'])
    expect(marks()).toHaveLength(0)
    fireEvent.click(page('C'), { detail: 1 })
    expect(useCanvasStore.getState().currentPageId).toBe('A')
  })

  it('いちばん上と下へも運べる', async () => {
    start('C')
    await move(2)
    drop()
    expect(names()).toEqual(['C', 'A', 'B'])
    start('C')
    await move(3 * ROW_HEIGHT)
    drop()
    expect(names()).toEqual(['A', 'B', 'C'])
  })

  it('元の場所のすぐ隣では、線を出さず、並びも変えない', async () => {
    start('B')
    await move(middleOf(1) + 10)
    expect(marks()).toHaveLength(0)
    drop()
    expect(names()).toEqual(['A', 'B', 'C'])
  })

  it('Esc を押すと、一覧を開いたまま、動かすのをやめる', async () => {
    start('A')
    await move(middleOf(2) + 4)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    drop()
    expect(names()).toEqual(['A', 'B', 'C'])
    expect(screen.getByRole('list')).toBeInTheDocument()
  })

  it('指では、右端のつまみをすぐにつかめる', async () => {
    const grip = row('A').querySelector(`[${DRAG_GRIP_ATTRIBUTE}]`)!
    await createDrag('touch').drag(grip, { x: 190, y: middleOf(0) }, { x: 190, y: middleOf(2) + 4 })
    expect(names()).toEqual(['B', 'C', 'A'])
  })

  it('名前を変えている欄では、つかまない', async () => {
    fireEvent.click(renameButton('A'))
    const input = screen.getByRole('textbox', { name: PAGE_LABELS.rename })
    await mouse.drag(input, { x: 20, y: middleOf(0) }, { x: 20, y: middleOf(2) + 4 })
    expect(names()).toEqual(['A', 'B', 'C'])
  })

  it('Alt+↑↓ で動かし、続けて動かせるよう、同じ行に留まる', async () => {
    const user = userEvent.setup()
    act(() => page('A').focus())
    await user.keyboard('{Alt>}{ArrowDown}{ArrowDown}{/Alt}')
    expect(names()).toEqual(['B', 'C', 'A'])
    expect(page('A')).toHaveFocus()
    await user.keyboard('{Alt>}{ArrowDown}{ArrowUp}{/Alt}')
    expect(names()).toEqual(['B', 'A', 'C'])
  })

  it('F2 で名前を変えられる', async () => {
    const user = userEvent.setup()
    act(() => page('B').focus())
    await user.keyboard('{F2}トップ{Enter}')
    expect(names()).toEqual(['A', 'トップ', 'C'])
  })
})
