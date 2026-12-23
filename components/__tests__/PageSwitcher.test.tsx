import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PAGE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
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
