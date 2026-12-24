import type { ComponentProps } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { addBoardInput } from '@/tests/boardInput'
import TextInput from '../TextInput'

type Props = Partial<ComponentProps<typeof TextInput>>

const input = () => screen.getByRole<HTMLInputElement>('textbox', { name: '名前' })

const show = (props: Props = {}) => {
  const onCommit = vi.fn()
  const onCancel = vi.fn()
  render(
    <TextInput
      label="名前"
      value="四角"
      onCommit={onCommit}
      onCancel={onCancel}
      isAutoFocus
      {...props}
    />
  )
  return { onCommit, onCancel }
}

describe('TextInput（文字の入力欄）', () => {
  it('開いたらすぐに、元の文字を打ち替えられる', async () => {
    const user = userEvent.setup()
    show()
    await user.keyboard('ボタン')
    expect(input()).toHaveValue('ボタン')
  })

  it('Enter で確定する', async () => {
    const user = userEvent.setup()
    const { onCommit } = show()
    await user.keyboard('ボタン{Enter}')
    expect(onCommit.mock.calls).toEqual([['ボタン']])
    expect(input()).not.toHaveFocus()
  })

  it('日本語の変換を確定する Enter では、入力を終えない', async () => {
    const user = userEvent.setup()
    const { onCommit } = show()
    await user.keyboard('名前')
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true })
    expect(onCommit).not.toHaveBeenCalled()
    expect(input()).toHaveFocus()
  })

  it('欄を離れたときにも確定する', async () => {
    const user = userEvent.setup()
    const { onCommit } = show()
    await user.keyboard('ボタン')
    await user.tab()
    expect(onCommit.mock.calls).toEqual([['ボタン']])
  })

  it('欄の外を押したときは、離れるのを待たずに確定する', async () => {
    const user = userEvent.setup()
    const { onCommit } = show()
    await user.keyboard('ボタン')
    fireEvent.pointerDown(document.body)
    expect(onCommit).toHaveBeenCalledWith('ボタン')
  })

  it('欄の外を押したときは、欄の入った小窓が閉じるより先に確定する', async () => {
    const user = userEvent.setup()
    const order: string[] = []
    const close = () => order.push('閉じる')
    // 小窓は欄より先に開いているため、同じ場所で受け取ると、閉じる方が先になる
    document.addEventListener('pointerdown', close, true)
    show({ onCommit: () => order.push('確定') })
    await user.keyboard('ボタン')
    fireEvent.pointerDown(document.body)
    document.removeEventListener('pointerdown', close, true)
    expect(order).toEqual(['確定', '閉じる'])
  })

  it('Esc を押すと、元の文字に戻してやめる', async () => {
    const user = userEvent.setup()
    const { onCommit, onCancel } = show()
    await user.keyboard('ボタン{Escape}')
    expect(input()).toHaveValue('四角')
    expect(onCommit).not.toHaveBeenCalled()
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('変えずに終えたときは、確定せずにやめたことにする', async () => {
    const user = userEvent.setup()
    const { onCommit, onCancel } = show()
    await user.keyboard('{Enter}')
    expect(onCommit).not.toHaveBeenCalled()
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('確定しても受け付けられなかった文字は、欄に残らず元に戻る', async () => {
    const user = userEvent.setup()
    show()
    await user.keyboard('使えない名前{Enter}')
    expect(input()).toHaveValue('四角')
  })

  it('打っている途中に外から文字が変わったら、変わった後の文字を見せる', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <TextInput label="名前" value="四角" onCommit={vi.fn()} isAutoFocus />
    )
    await user.keyboard('ボタ')
    rerender(<TextInput label="名前" value="丸" onCommit={vi.fn()} isAutoFocus />)
    expect(input()).toHaveValue('丸')
  })

  it('複数行では、Enter は改行になる', async () => {
    const user = userEvent.setup()
    const { onCommit } = show({ isMultiline: true })
    await user.keyboard('1行目{Enter}2行目')
    expect(input()).toHaveValue('1行目\n2行目')
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('複数行では、Ctrl を押しながらの Enter で確定する', async () => {
    const user = userEvent.setup()
    const { onCommit } = show({ isMultiline: true })
    await user.keyboard('1行目{Enter}2行目{Control>}{Enter}{/Control}')
    expect(onCommit.mock.calls).toEqual([['1行目\n2行目']])
  })

  it.each([
    ['1行', 1],
    ['1\n2\n3', 3],
    ['1\n2\n3\n4\n5\n6', 4],
  ])('複数行の欄は、書いた行数に合わせて、4行まで伸びる（%j）', (value, rows) => {
    show({ isMultiline: true, value })
    expect(input()).toHaveAttribute('rows', String(rows))
  })

  it.each(['Enter', 'Escape'])(
    '%s では欄を離れるだけで、押し続けたキーが、ボードで書いている文字に入らない',
    async (key) => {
      const user = userEvent.setup()
      const board = addBoardInput()
      show()
      await user.keyboard(`ボタン{${key}}`)
      expect(document.body).toHaveFocus()
      expect(board).toHaveValue('')
      board.remove()
    }
  )
})
