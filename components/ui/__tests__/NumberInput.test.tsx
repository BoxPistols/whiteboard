import { useState, type ComponentProps } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { addBoardInput } from '@/tests/boardInput'
import NumberInput from '../NumberInput'

type Props = Partial<ComponentProps<typeof NumberInput>>

const input = () => screen.getByRole<HTMLInputElement>('textbox', { name: '幅' })

// 値を持つ側（選んだ図形）の代わり。変えた値は、そのまま欄に戻ってくる
const show = ({ value: initial = 100, ...rest }: Props = {}) => {
  const onChange = vi.fn()
  function Owner() {
    const [value, setValue] = useState<number | undefined>(initial)
    const handleChange = (next: number) => {
      onChange(next)
      setValue(next)
    }
    return <NumberInput label="幅" value={value} onChange={handleChange} {...rest} />
  }
  render(<Owner />)
  return onChange
}

// 選んだ要素ごとに値が違うとき
const showMixed = () => {
  const onChange = vi.fn()
  render(<NumberInput label="幅" value={undefined} onChange={onChange} />)
  return onChange
}

describe('NumberInput（数値の入力欄）', () => {
  it('打っている途中では値を変えず、Enter で1回だけ変える', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('240')
    expect(onChange).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    expect(onChange.mock.calls).toEqual([[240]])
    expect(input()).not.toHaveFocus()
  })

  it('式を打つと、計算した値になる', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('120*2{Enter}')
    expect(onChange).toHaveBeenCalledWith(240)
    expect(input()).toHaveValue('240')
  })

  it('欄を離れたときにも確定する', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('240')
    await user.tab()
    expect(onChange.mock.calls).toEqual([[240]])
  })

  it('欄の外を押すと、押した先が反応するより前に確定する', async () => {
    const user = userEvent.setup()
    const onChange = show()
    const order: string[] = []
    onChange.mockImplementation(() => order.push('確定'))
    const board = document.createElement('div')
    document.body.append(board)
    board.addEventListener('pointerdown', () => order.push('ボード'))
    await user.clear(input())
    await user.keyboard('240')
    await user.pointer({ target: board, keys: '[MouseLeft>]' })
    expect(order).toEqual(['確定', 'ボード'])
    board.remove()
  })

  it('計算できない文字は捨てて、元の値に戻す', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('abc{Enter}')
    expect(onChange).not.toHaveBeenCalled()
    expect(input()).toHaveValue('100')
  })

  it('Esc を押すと、打ちかけの値を捨てて欄を離れる', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('240{Escape}')
    await waitFor(() => expect(input()).not.toHaveFocus())
    expect(onChange).not.toHaveBeenCalled()
    expect(input()).toHaveValue('100')
  })

  it.each([
    ['↑ で1増える', '{ArrowUp}', 101],
    ['↓ で1減る', '{ArrowDown}', 99],
    ['Shift を押しながらの ↑ で10増える', '{Shift>}{ArrowUp}{/Shift}', 110],
    ['Shift を押しながらの ↓ で10減る', '{Shift>}{ArrowDown}{/Shift}', 90],
  ])('%s', async (_label, keys, expected) => {
    const user = userEvent.setup()
    const onChange = show()
    input().focus()
    await user.keyboard(keys)
    expect(onChange.mock.calls).toEqual([[expected]])
  })

  it('打ちかけの値で ↑ を押すと、打った値から増える', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('50{ArrowUp}')
    expect(onChange).toHaveBeenCalledWith(51)
  })

  it.each([
    ['大きすぎる値は、いちばん大きな値になる', '500', 100],
    ['小さすぎる値は、いちばん小さな値になる', '-20', 0],
  ])('%s', async (_label, typed, expected) => {
    const user = userEvent.setup()
    const onChange = show({ value: 50, min: 0, max: 100 })
    await user.clear(input())
    await user.keyboard(`${typed}{Enter}`)
    expect(onChange).toHaveBeenCalledWith(expected)
  })

  it('割り切れない値は、小数点以下2桁にまとめる', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('100/3{Enter}')
    expect(onChange).toHaveBeenCalledWith(33.33)
  })

  it('同じ値を打ち直したときは、変更として扱わない', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('50*2{Enter}')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('要素ごとに値が違うときは、数字の代わりに「混在」と見せる', () => {
    showMixed()
    expect(input()).toHaveValue('')
    expect(input()).toHaveAttribute('placeholder', '混在')
  })

  it('値が違うままの欄に数字を打つと、その値にそろえる', async () => {
    const user = userEvent.setup()
    const onChange = showMixed()
    await user.type(input(), '40{Enter}')
    expect(onChange.mock.calls).toEqual([[40]])
  })

  it('値が違うままの欄に触れただけでは、値を変えない', async () => {
    const user = userEvent.setup()
    const onChange = showMixed()
    await user.click(input())
    await user.tab()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('値が違うままの欄で ↑↓ を押すと、要素ごとの値から増減し、範囲の端で止まる', async () => {
    const user = userEvent.setup()
    const [onChange, onStep] = [vi.fn(), vi.fn()]
    render(
      <NumberInput
        label="幅"
        value={undefined}
        onChange={onChange}
        onStep={onStep}
        min={1}
        max={50}
      />
    )
    const stepped = () => [16, 45].map(onStep.mock.lastCall![0])
    await user.click(input())
    await user.keyboard('{ArrowUp}')
    expect(stepped()).toEqual([17, 46])
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    expect(stepped()).toEqual([26, 50])
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(stepped()).toEqual([6, 35])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('日本語の変換を確定する Enter では、まだ確定しない', async () => {
    const user = userEvent.setup()
    const onChange = show()
    await user.clear(input())
    await user.keyboard('２００')
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true })
    expect(onChange).not.toHaveBeenCalled()
    expect(input()).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onChange).toHaveBeenCalledWith(200)
  })

  it('打っている途中で別の要素に選び替わったら、打ちかけの値を捨てる', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = render(<NumberInput label="幅" value={100} onChange={onChange} />)
    await user.clear(input())
    await user.keyboard('240')
    rerender(<NumberInput label="幅" value={60} onChange={onChange} />)
    expect(input()).toHaveValue('60')
    await user.tab()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('欄に居る間に、取り消しなどで値が変わっても、続けて打てば置き換わる', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = render(<NumberInput label="幅" value={100} onChange={onChange} />)
    input().focus()
    rerender(<NumberInput label="幅" value={60} onChange={onChange} />)
    await user.keyboard('25{Enter}')
    expect(onChange.mock.calls).toEqual([[25]])
  })

  it('使えない状態では、打てない', async () => {
    const user = userEvent.setup()
    const onChange = show({ isDisabled: true })
    await user.type(input(), '5{Enter}')
    expect(input()).toBeDisabled()
    expect(onChange).not.toHaveBeenCalled()
  })

  it.each(['Enter', 'Escape'])(
    '%s では欄を離れるだけで、押し続けたキーが、ボードで書いている文字に入らない',
    async (key) => {
      const user = userEvent.setup()
      const board = addBoardInput()
      show()
      await user.click(input())
      await user.keyboard(`40{${key}}`)
      await waitFor(() => expect(document.body).toHaveFocus())
      expect(board).toHaveValue('')
      board.remove()
    }
  )
})
