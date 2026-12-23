import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ColorPicker from '../ColorPicker'
import { COLOR_LABELS } from '@/lib/editor/labels'

const swatches = () => screen.getAllByRole('button').slice(0, 28)
const place = (name: string) => {
  const button = screen.getByRole('button', { name })
  return [...(button.parentElement?.children ?? [])].indexOf(button)
}

describe('ColorPicker（色を選ぶ小窓）', () => {
  it('選んでいる色の見本にだけ、チェックの印を重ねる', () => {
    render(<ColorPicker value="#E5484D" onChange={vi.fn()} />)
    const checked = swatches().filter((button) => button.querySelector('svg path[d^="M5 12l5"]'))
    expect(checked).toHaveLength(1)
    expect(checked[0]).toBe(screen.getByRole('button', { name: '赤', pressed: true }))
  })

  it('チェックの印は、見本の色の上で読める方の色（白か黒）にする', () => {
    const { rerender } = render(<ColorPicker value="#000000" onChange={vi.fn()} />)
    const mark = (name: string) =>
      screen.getByRole('button', { name }).querySelector('svg')?.parentElement
    expect(mark('黒')).toHaveStyle({ color: '#ffffff' })
    rerender(<ColorPicker value="#FFFFFF" onChange={vi.fn()} />)
    expect(mark('白')).toHaveStyle({ color: '#000000' })
  })

  it('「透明」を出さない小窓でも、同じ色は同じ場所に並ぶ', () => {
    const { unmount } = render(<ColorPicker value="#FFFFFF" onChange={vi.fn()} />)
    const before = ['白', '赤', '濃い桃'].map(place)
    unmount()
    render(<ColorPicker value="#FFFFFF" onChange={vi.fn()} hasTransparent={false} />)
    expect(screen.queryByRole('button', { name: '透明' })).not.toBeInTheDocument()
    expect(['白', '赤', '濃い桃'].map(place)).toEqual(before)
  })

  it('以前の版で登録した色は、最近使った色とは別に、すべて選べる', async () => {
    const colors = Array.from({ length: 20 }, (_, i) => `#0000${(16 + i).toString(16)}`)
    localStorage.setItem('custom-colors', JSON.stringify(colors))
    localStorage.setItem('twb-recent-colors', JSON.stringify(['#abcdef']))
    const onChange = vi.fn()
    render(<ColorPicker value="#E5484D" onChange={onChange} />)
    const listed = (title: string) =>
      within(screen.getByText(title).parentElement!)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    expect(listed(COLOR_LABELS.recent)).toEqual(['#abcdef'])
    expect(listed(COLOR_LABELS.registered)).toEqual(colors)
    await userEvent.click(screen.getByRole('button', { name: colors[19] }))
    expect(onChange).toHaveBeenCalledWith(colors[19])
  })
})
