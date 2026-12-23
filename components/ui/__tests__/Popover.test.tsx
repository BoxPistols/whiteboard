import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Dialog from '../Dialog'
import MenuButton from '../MenuButton'
import NumberInput from '../NumberInput'
import PopoverButton from '../PopoverButton'
import { PopoverScope } from '../PopoverScope'

const popover = (name: string) => screen.queryByRole('dialog', { name })
const button = (name: string) => screen.getByRole('button', { name })

// 小窓の中から、さらに小窓とメニューが開く
const show = () =>
  render(
    <>
      <input aria-label="付箋の文字" />
      <PopoverButton label="線" face="線">
        <NumberInput label="太さ" value={2} onChange={vi.fn()} />
        <PopoverButton label="色" face="色">
          <button type="button">赤</button>
        </PopoverButton>
        <MenuButton
          label="その他"
          getGroups={() => [[{ id: 'reset', label: '元に戻す' }]]}
          onSelect={vi.fn()}
        >
          …
        </MenuButton>
      </PopoverButton>
    </>
  )

describe('Popover（小窓）', () => {
  it('外側を押すと閉じる', async () => {
    const user = userEvent.setup()
    show()
    await user.click(button('線'))
    expect(popover('線')).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(popover('線')).toBeNull()
  })

  it('中を押しても閉じない', async () => {
    const user = userEvent.setup()
    show()
    await user.click(button('線'))
    await user.click(screen.getByLabelText('太さ'))
    expect(popover('線')).toBeInTheDocument()
  })

  it('元のボタンをもう一度押すと閉じる', async () => {
    const user = userEvent.setup()
    show()
    await user.click(button('線'))
    await user.click(button('線'))
    expect(popover('線')).toBeNull()
  })

  it('中から開いた小窓を押しても、元の小窓は閉じない', async () => {
    const user = userEvent.setup()
    show()
    await user.click(button('線'))
    await user.click(button('色'))
    await user.click(button('赤'))
    expect(popover('色')).toBeInTheDocument()
    expect(popover('線')).toBeInTheDocument()
  })

  it('中から開いたメニューで選んでも、元の小窓は閉じない', async () => {
    const user = userEvent.setup()
    show()
    await user.click(button('線'))
    await user.click(button('その他'))
    await user.click(screen.getByRole('menuitem', { name: '元に戻す' }))
    expect(popover('線')).toBeInTheDocument()
  })

  it('Esc は、手前に開いたものから1つずつ閉じる', async () => {
    const user = userEvent.setup()
    show()
    await user.click(button('線'))
    await user.click(button('色'))
    await user.keyboard('{Escape}')
    expect(popover('色')).toBeNull()
    expect(popover('線')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(popover('線')).toBeNull()
  })

  it('小窓を閉じる Esc は、背後のボードに届かない', async () => {
    const user = userEvent.setup()
    const onBoardKey = vi.fn()
    window.addEventListener('keydown', onBoardKey)
    show()
    await user.click(button('線'))
    await user.keyboard('{Escape}')
    expect(onBoardKey).not.toHaveBeenCalled()
    window.removeEventListener('keydown', onBoardKey)
  })

  it('開いている間も、取り消しなどのキーはボードに届く', async () => {
    const user = userEvent.setup()
    const onBoardKey = vi.fn()
    window.addEventListener('keydown', onBoardKey)
    show()
    await user.click(button('線'))
    await user.keyboard('z')
    expect(onBoardKey).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', onBoardKey)
  })

  it('中の入力欄で Esc を押すと、まず入力だけをやめる', async () => {
    const user = userEvent.setup()
    show()
    await user.click(button('線'))
    const input = screen.getByLabelText('太さ')
    await user.clear(input)
    await user.keyboard('8{Escape}')
    expect(input).toHaveValue('2')
    expect(popover('線')).toBeInTheDocument()
  })

  it('日本語の変換をやめる Esc では、閉じない', async () => {
    const user = userEvent.setup()
    show()
    await user.click(button('線'))
    fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true })
    expect(popover('線')).toBeInTheDocument()
  })

  it('キー操作で開くと中へ移り、閉じると元のボタンに戻る', async () => {
    const user = userEvent.setup()
    show()
    button('線').focus()
    await user.keyboard('{Enter}')
    expect(screen.getByLabelText('太さ')).toHaveFocus()
    fireEvent.pointerDown(document.body)
    expect(button('線')).toHaveFocus()
  })

  describe('画面を覆うダイアログが開いたとき', () => {
    const openDialog = () =>
      render(
        <Dialog title="使い方" onClose={vi.fn()}>
          <button type="button">次へ</button>
        </Dialog>
      )

    it('後ろに残らずに閉じる', async () => {
      const user = userEvent.setup()
      show()
      await user.click(button('線'))
      openDialog()
      expect(popover('線')).toBeNull()
    })

    it('ダイアログに移ったフォーカスを、元のボタンに戻さない', async () => {
      const user = userEvent.setup()
      show()
      button('線').focus()
      await user.keyboard('{Enter}')
      openDialog()
      expect(popover('使い方')).toContainElement(document.activeElement as HTMLElement)
    })
  })

  it('マウスで開いたときは、文字を打っている場所から離れない', async () => {
    const user = userEvent.setup()
    show()
    const editing = screen.getByLabelText('付箋の文字')
    await user.click(editing)
    await user.click(button('線'))
    expect(popover('線')).toBeInTheDocument()
    expect(editing).toHaveFocus()
  })

  describe('変えている要素を隠さない', () => {
    const showIn = (reveal?: () => void) =>
      render(
        <PopoverScope.Provider value={{ getAvoid: () => new DOMRect(0, 0, 100, 100), reveal }}>
          <PopoverButton label="線" face="線">
            中身
          </PopoverButton>
        </PopoverScope.Provider>
      )

    it('ボードを動かす画面では、置く位置が決まってから、要素を見える所へ出す', async () => {
      const user = userEvent.setup()
      const reveal = vi.fn(() => {
        // 位置が決まる前に動かすと、画面の左上にあるものとして動かしてしまう
        expect(popover('線')?.style.opacity).toBe('')
        expect(popover('線')).toHaveAttribute('data-overlay', 'float')
      })
      showIn(reveal)
      await user.click(button('線'))
      expect(reveal).toHaveBeenCalledTimes(1)
    })

    it('ほかの画面では、小窓をボードを隠すものとして数えない', async () => {
      const user = userEvent.setup()
      showIn()
      await user.click(button('線'))
      expect(popover('線')).not.toHaveAttribute('data-overlay')
    })
  })
})
