import { describe, it, expect, beforeEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { named } from '@/tests/buttonName'
import Toolbar from '../Toolbar'
import { FIRST_TOOLS } from '@/lib/editor/toolGroups'
import { useCanvasStore } from '@/lib/store'

const button = (name: string) => screen.getByRole('button', { name: named(name) })

describe('Toolbar', () => {
  beforeEach(() => {
    useCanvasStore.setState({
      selectedTool: 'select',
      isToolLocked: false,
      scaleMode: false,
      fabricCanvas: null,
      lastTools: FIRST_TOOLS,
    })
  })

  it('ツールを1列に並べる', () => {
    render(<Toolbar />)
    const names = within(screen.getByRole('toolbar'))
      .getAllByRole('button')
      .map((el) => el.getAttribute('aria-label'))
    expect(names).toEqual([
      '選択',
      '手のひら',
      '拡大縮小',
      '付箋',
      '図形: 四角',
      '線・矢印: 矢印',
      '文字',
      'ペン',
      '消しゴム',
      'フレーム',
    ])
  })

  it('狭い画面では拡大縮小を省き、2本指で代わりができる手のひらは、入る幅のときだけ出す', () => {
    render(<Toolbar isRoomy={false} />)
    expect(screen.queryByRole('button', { name: '拡大縮小' })).toBeNull()
    expect(button('手のひら').parentElement).toHaveClass(
      'hidden',
      '[@container_(min-width:28rem)]:contents'
    )
    expect(button('付箋')).toBeInTheDocument()
  })

  it('押したツールに切り替わり、選んでいるものがわかる', async () => {
    const user = userEvent.setup()
    render(<Toolbar />)
    expect(button('選択')).toHaveAttribute('aria-pressed', 'true')

    await user.click(button('付箋'))
    expect(useCanvasStore.getState().selectedTool).toBe('sticky')
    expect(button('付箋')).toHaveAttribute('aria-pressed', 'true')
    expect(button('選択')).toHaveAttribute('aria-pressed', 'false')
  })

  it('同じツールをもう一度押すと固定され、さらに押すと外れる', async () => {
    const user = userEvent.setup()
    render(<Toolbar />)
    await user.click(button('付箋'))
    expect(useCanvasStore.getState().isToolLocked).toBe(false)
    await user.click(button('付箋'))
    expect(useCanvasStore.getState().isToolLocked).toBe(true)
    expect(button('付箋')).toHaveAccessibleName('付箋: 続けて使う')
    await user.click(button('付箋'))
    expect(useCanvasStore.getState().isToolLocked).toBe(false)
  })

  it('図形のボタンは四角を選びつつ、ほかの図形を選べる小窓を開く', async () => {
    const user = userEvent.setup()
    render(<Toolbar />)
    await user.click(button('図形'))
    expect(useCanvasStore.getState().selectedTool).toBe('rectangle')

    await user.click(within(screen.getByRole('dialog', { name: '図形' })).getByLabelText('丸'))
    expect(useCanvasStore.getState().selectedTool).toBe('circle')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('前回使った図形を覚えていて、次に押したときに選ぶ', async () => {
    const user = userEvent.setup()
    render(<Toolbar />)
    await user.click(button('図形'))
    await user.click(within(screen.getByRole('dialog', { name: '図形' })).getByLabelText('ひし形'))
    await user.click(button('選択'))
    expect(button('図形')).toHaveAccessibleName('図形: ひし形')
    await user.click(button('図形'))
    expect(useCanvasStore.getState().selectedTool).toBe('diamond')
  })

  it('キーで描く道具を選ぶと、続けて押すキーがボードに届くよう、フォーカスがボタンから離れる', async () => {
    const user = userEvent.setup()
    render(<Toolbar />)
    button('付箋').focus()
    await user.keyboard('{Enter}')
    expect(useCanvasStore.getState().selectedTool).toBe('sticky')
    expect(document.body).toHaveFocus()

    button('図形').focus()
    await user.keyboard('{Enter}')
    within(screen.getByRole('dialog', { name: '図形' }))
      .getByLabelText('丸')
      .focus()
    await user.keyboard('{Enter}')
    expect(useCanvasStore.getState().selectedTool).toBe('circle')
    expect(document.body).toHaveFocus()
  })

  it('選択のように、続けて置かない道具では、フォーカスはボタンに残る', async () => {
    const user = userEvent.setup()
    render(<Toolbar />)
    button('選択').focus()
    await user.keyboard('{Enter}')
    expect(button('選択')).toHaveFocus()
  })

  it('←→ で隣のツールへ移り、Esc でボードへ戻る', async () => {
    const user = userEvent.setup()
    render(<Toolbar />)
    button('選択').focus()
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
    expect(button('付箋')).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(button('拡大縮小')).toHaveFocus()
    await user.keyboard('{End}{ArrowRight}')
    expect(button('選択')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(document.body).toHaveFocus()
  })

  it('拡大縮小の間は、選択ツールではなく拡大縮小を選んでいる表示にする', () => {
    useCanvasStore.setState({ scaleMode: true })
    render(<Toolbar />)
    expect(button('拡大縮小')).toHaveAttribute('aria-pressed', 'true')
    expect(button('選択')).toHaveAttribute('aria-pressed', 'false')
  })

  it('小窓をキーで開いたままほかのツールに変えると、小窓が閉じ、キーがボードに効く', async () => {
    const user = userEvent.setup()
    render(<Toolbar />)
    act(() => button('図形').focus())
    await user.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: '図形' })).toBeInTheDocument()

    act(() => useCanvasStore.getState().setSelectedTool('text'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body).toHaveFocus()
  })

  it('隠れてから出し直しても、最後に使った図形と線を覚えている', () => {
    act(() => {
      useCanvasStore.getState().setSelectedTool('circle')
      useCanvasStore.getState().setSelectedTool('line')
      useCanvasStore.getState().setSelectedTool('select')
    })
    const { unmount } = render(<Toolbar />)
    unmount()
    render(<Toolbar />)
    expect(screen.getByRole('button', { name: '図形: 丸' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '線・矢印: 線' })).toBeInTheDocument()
  })
})
