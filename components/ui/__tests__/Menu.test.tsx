import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Menu, { type MenuItem } from '../Menu'
import MenuButton from '../MenuButton'

const GROUPS: MenuItem[][] = [
  [
    { id: 'copy', label: 'コピー' },
    { id: 'paste', label: '貼り付け', isDisabled: true },
    { id: 'duplicate', label: '複製' },
  ],
  [{ id: 'delete', label: '削除', isDanger: true }],
]

const item = (name: string) => screen.getByRole('menuitem', { name })

// ボードの右クリックのように、押した場所に開く
const openAt = (groups = GROUPS) => {
  const onSelect = vi.fn()
  const onClose = vi.fn()
  render(
    <Menu
      label="ボードの操作"
      at={{ x: 10, y: 10 }}
      groups={groups}
      onSelect={onSelect}
      onClose={onClose}
    />
  )
  return { onSelect, onClose }
}

const showButton = () => {
  const onSelect = vi.fn()
  render(
    <MenuButton label="その他" getGroups={() => GROUPS} onSelect={onSelect}>
      …
    </MenuButton>
  )
  return { onSelect, button: screen.getByRole('button', { name: 'その他' }) }
}

describe('Menu（メニュー）', () => {
  afterEach(() => vi.restoreAllMocks())

  it('範囲を渡すと、それを隠さない所に開く', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600)
    // 上にも下にも入らないため、右に開く（jsdom の画面は 1024×768）
    const at = { left: 300, top: 300, right: 500, bottom: 400 }
    render(<Menu label="操作" at={at} groups={GROUPS} onSelect={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('menu')).toHaveStyle({ left: '94px', top: '160px' })
  })

  it('↓ で次の項目へ移り、最後まで行くと先頭に戻る', async () => {
    const user = userEvent.setup()
    openAt()
    await user.keyboard('{ArrowDown}')
    expect(item('コピー')).toHaveFocus()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(item('削除')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(item('コピー')).toHaveFocus()
  })

  it('↑ で前の項目へ移り、先頭からは最後へ移る', async () => {
    const user = userEvent.setup()
    openAt()
    await user.keyboard('{ArrowUp}')
    expect(item('削除')).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(item('複製')).toHaveFocus()
  })

  it('使えない項目は、矢印キーで飛ばす', async () => {
    const user = userEvent.setup()
    openAt()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(item('複製')).toHaveFocus()
  })

  it('Home で先頭、End で最後の項目へ移る', async () => {
    const user = userEvent.setup()
    openAt()
    await user.keyboard('{End}')
    expect(item('削除')).toHaveFocus()
    await user.keyboard('{Home}')
    expect(item('コピー')).toHaveFocus()
  })

  it('Enter で選ぶと、メニューを閉じてから実行する', async () => {
    const user = userEvent.setup()
    const { onSelect, onClose } = openAt()
    await user.keyboard('{ArrowUp}{Enter}')
    expect(onSelect.mock.calls).toEqual([['delete']])
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onSelect.mock.invocationCallOrder[0])
  })

  it('使えない項目を押しても、何も起きず開いたままになる', async () => {
    const user = userEvent.setup()
    const { onSelect, onClose } = openAt()
    await user.click(item('貼り付け'))
    expect(onSelect).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it.each([
    ['Esc', '{Escape}'],
    ['Tab', '{Tab}'],
  ])('%s で、何も選ばずに閉じる', async (_label, key) => {
    const user = userEvent.setup()
    const { onSelect, onClose } = openAt()
    await user.keyboard(key)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('開いている間のキー操作は、背後のボードに届かない', async () => {
    const user = userEvent.setup()
    const onBoardKey = vi.fn()
    window.addEventListener('keydown', onBoardKey)
    openAt()
    await user.keyboard('v{Delete}{ArrowDown}{Escape}')
    expect(onBoardKey).not.toHaveBeenCalled()
    window.removeEventListener('keydown', onBoardKey)
  })

  it('外側を押すと閉じる', () => {
    const { onClose } = openAt()
    fireEvent.pointerDown(document.body)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('別のアプリに切り替えると閉じる', () => {
    const { onClose } = openAt()
    fireEvent.blur(window)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('オン・オフのある項目は、いまの状態がわかる', () => {
    openAt([
      [
        { id: 'grid', label: '方眼', isChecked: true },
        { id: 'dots', label: '点', isChecked: false },
      ],
    ])
    expect(screen.getByRole('menuitemcheckbox', { name: '方眼' })).toBeChecked()
    expect(screen.getByRole('menuitemcheckbox', { name: '点' })).not.toBeChecked()
  })

  it('1つだけを選ぶ項目は、選んでいるものが読み上げで分かる', () => {
    openAt([
      [
        { id: 'light', label: '明るい', isRadio: true, isChecked: true },
        { id: 'dark', label: '暗い', isRadio: true, isChecked: false },
      ],
    ])
    expect(screen.getByRole('menuitemradio', { name: '明るい' })).toBeChecked()
    expect(screen.getByRole('menuitemradio', { name: '暗い' })).not.toBeChecked()
  })
})

describe('MenuButton（メニューの開くボタン）', () => {
  it('押すと開き、もう一度押すと閉じる', async () => {
    const user = userEvent.setup()
    const { button } = showButton()
    await user.click(button)
    expect(screen.getByRole('menu', { name: 'その他' })).toBeInTheDocument()
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await user.click(button)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('キー操作で開いて閉じると、元のボタンに戻る', async () => {
    const user = userEvent.setup()
    const { button } = showButton()
    await user.tab()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('menu')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(button).toHaveFocus()
  })

  it('項目を選ぶと、メニューは閉じて、その操作が伝わる', async () => {
    const user = userEvent.setup()
    const { onSelect, button } = showButton()
    await user.click(button)
    await user.click(item('複製'))
    expect(onSelect.mock.calls).toEqual([['duplicate']])
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
