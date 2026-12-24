import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DEFAULT_SHORTCUTS } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'
import ShortcutsModal from '../ShortcutsModal'

// 名前で行を探す。同じ名前がマウスの操作にもあるため、キーの一覧の中だけを見る
const row = (label: string) => {
  const list = screen.getByRole('heading', { name: 'キー' }).closest('section')!
  return within(list).getByText(label, { selector: 'li > span' }).closest('li')!
}
const keysOf = (label: string) =>
  [...row(label).querySelectorAll('kbd')].map((key) => key.textContent)
const keyButton = (label: string) => within(row(label)).getByRole('button')
const resetButton = () => screen.queryByText('はじめのキーに戻す')
const savedKeys = () => JSON.parse(localStorage.getItem('twb-shortcuts') ?? 'null')

const open = () => {
  render(<ShortcutsModal />)
  return userEvent.setup()
}

describe('ShortcutsModal', () => {
  beforeEach(() => {
    useCanvasStore.setState({ shortcuts: DEFAULT_SHORTCUTS, showShortcutsModal: true })
  })

  it('開いていないときは何も出さない', () => {
    useCanvasStore.setState({ showShortcutsModal: false })
    open()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('カテゴリごとに、操作の名前とキーが並ぶ', () => {
    open()
    expect(screen.getByRole('dialog', { name: '使い方とキー操作' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 4 }).map((el) => el.textContent)).toEqual([
      'ツール',
      '編集',
      '選ぶ・動かす',
      'まとめる',
      '重なりと状態',
      '表示',
    ])
    expect(keysOf('四角')).toEqual(['R'])
    expect(keysOf('画像としてコピー')).toEqual(['Ctrl', 'Shift', 'C'])
  })

  it('矢印キーは2行にまとめ、変えられない', () => {
    open()
    expect(keysOf('動かす')).toEqual(['↑↓←→'])
    expect(keysOf('大きく動かす')).toEqual(['Shift', '↑↓←→'])
    expect(screen.queryByText('上へ動かす')).toBeNull()
    expect(within(row('動かす')).queryByRole('button')).toBeNull()
  })

  it('ブラウザが決めているキー（コピーなど）は変えられない', () => {
    open()
    expect(within(row('コピー')).queryByRole('button')).toBeNull()
  })

  it('マウスでは、マウスでの操作を出す', () => {
    open()
    expect(screen.getByRole('heading', { name: 'マウスでの操作' })).toBeInTheDocument()
    expect(screen.getByText('右クリック')).toBeInTheDocument()
  })

  it('指で操作する端末では、指での操作を出す', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      ...window.matchMedia(''),
      matches: true,
    })
    open()
    expect(screen.getByRole('heading', { name: '指での操作' })).toBeInTheDocument()
    expect(screen.getByText('長押し')).toBeInTheDocument()
    expect(screen.queryByText('右クリック')).toBeNull()
  })

  it('キーの札を押し、次に押した組み合わせが新しいキーになる', async () => {
    const user = open()
    await user.click(keyButton('四角'))
    expect(keyButton('四角')).toHaveTextContent('キーを押す…')

    // 修飾キーだけなら、続きを待つ
    await user.keyboard('{Control>}')
    expect(keyButton('四角')).toHaveTextContent('キーを押す…')
    await user.keyboard('j{/Control}')
    expect(keysOf('四角')).toEqual(['Ctrl', 'J'])
    expect(savedKeys()).toEqual([
      { id: 'tool-rectangle', customKey: 'j', modifiers: { meta: true } },
    ])
  })

  it('ダブルクリックしても、新しいキーを待つ', async () => {
    const user = open()
    await user.dblClick(keyButton('四角'))
    await user.keyboard('j')
    expect(keysOf('四角')).toEqual(['J'])
  })

  it('Enter を割り当てて押し続けても、また待ち始めない', async () => {
    const user = open()
    const button = keyButton('文字を書く・中へ入る')
    await user.click(button)
    await user.keyboard('{Enter>}')
    // 打ち消さないと、ブラウザは繰り返しのたびにボタンを押したものとして扱う
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false)
    expect(keysOf('文字を書く・中へ入る')).toEqual(['Enter'])
  })

  it('ほかの操作で使っているキーは断り、続けて別のキーを待つ', async () => {
    const user = open()
    await user.click(keyButton('四角'))
    await user.keyboard('o')
    expect(keyButton('四角')).toHaveTextContent('「丸」で使用中')
    expect(screen.getByRole('status')).toHaveTextContent('「丸」で使用中')
    expect(savedKeys()).toBeNull()

    await user.keyboard('j')
    expect(keysOf('四角')).toEqual(['J'])
    expect(keysOf('丸')).toEqual(['O'])
  })

  it('Esc は、まず変更をやめ、もう一度押すと画面を閉じる', async () => {
    const user = open()
    await user.click(keyButton('四角'))
    await user.keyboard('{Escape}')
    expect(keysOf('四角')).toEqual(['R'])
    expect(useCanvasStore.getState().showShortcutsModal).toBe(true)

    await user.keyboard('{Escape}')
    expect(useCanvasStore.getState().showShortcutsModal).toBe(false)
  })

  it('ほかの所を押すか、Tab を押すと、変えずにやめる', async () => {
    const user = open()
    await user.click(keyButton('四角'))
    await user.click(screen.getByRole('heading', { name: '使い方とキー操作' }))
    expect(keysOf('四角')).toEqual(['R'])

    await user.click(keyButton('四角'))
    await user.tab()
    expect(keysOf('四角')).toEqual(['R'])
  })

  it('待っている間の打鍵は、ボードに届かない', async () => {
    const onKeyDown = vi.fn()
    window.addEventListener('keydown', onKeyDown)
    const user = open()
    await user.click(keyButton('四角'))
    await user.keyboard('oj')
    expect(onKeyDown).not.toHaveBeenCalled()

    await user.keyboard('j')
    expect(onKeyDown).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', onKeyDown)
  })

  it('待っている間にキーを離したことは、ボードに伝える', async () => {
    const onKeyUp = vi.fn()
    window.addEventListener('keyup', onKeyUp)
    const user = open()
    await user.click(keyButton('四角'))
    // 画面を動かすために押していた Space を、待っている間に離したとき
    fireEvent.keyUp(keyButton('四角'), { key: ' ', code: 'Space' })
    expect(onKeyUp).toHaveBeenCalledTimes(1)
    expect(keyButton('四角')).toHaveTextContent('キーを押す…')
    window.removeEventListener('keyup', onKeyUp)
  })

  it('日本語の変換中のキーと、押し続けたキーは受け付けない', async () => {
    const user = open()
    await user.click(keyButton('四角'))
    fireEvent.keyDown(window, { key: 'j', code: 'KeyJ', isComposing: true })
    fireEvent.keyDown(window, { key: 'j', code: 'KeyJ', repeat: true })
    expect(keyButton('四角')).toHaveTextContent('キーを押す…')
  })

  it('変えたときだけ「はじめのキーに戻す」が出て、すべて戻せる', async () => {
    const user = open()
    expect(resetButton()).toBeNull()
    await user.click(keyButton('四角'))
    await user.keyboard('j')
    await user.click(resetButton()!)
    expect(keysOf('四角')).toEqual(['R'])
    expect(savedKeys()).toBeNull()
    expect(resetButton()).toBeNull()
  })
})
