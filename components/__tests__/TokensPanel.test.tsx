import { Profiler } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fabric } from 'fabric'
import TokensPanel from '../TokensPanel'
import { LIGHT_CANVAS_BG } from '@/lib/slices/themeSlice'
import { useCanvasStore } from '@/lib/store'
import { createEmptyTokensData, TOKEN_LABELS } from '@/lib/tokens/tokenConstants'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'

const store = () => useCanvasStore.getState()
const visible = () => withoutRemoved(store().tokensData)
const tokenNamed = (name: string) => visible().tokens.find((t) => t.name === name)
const row = (name: string) => screen.getByTitle(name)
const editor = () => screen.queryByRole('dialog')
const section = (title: string) =>
  within(screen.getByRole('heading', { name: title }).closest('section')!)

let canvas: fabric.Canvas

const select = (obj: fabric.Object) => {
  canvas.add(obj)
  canvas.setActiveObject(obj)
  store().updateObjectProperty('opacity', 1)
  return obj
}
const addRect = () =>
  select(
    new fabric.Rect({
      width: 100,
      height: 50,
      fill: '#111111',
      stroke: '#222222',
      strokeWidth: 2,
      rx: 6,
      data: { id: 'rect' },
    })
  )

describe('TokensPanel', () => {
  beforeEach(() => {
    // jsdom には 2D 描画が無いため、描画だけを無効にする
    canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    useCanvasStore.setState({
      fabricCanvas: canvas,
      theme: 'light',
      canvasBackground: LIGHT_CANVAS_BG,
      tokensData: createEmptyTokensData(),
      selectedObjectProps: null,
      showTokenManager: false,
    })
  })

  it('1つも無いときは、基本セットの追加と、一覧への入口を出す', async () => {
    const user = userEvent.setup()
    render(<TokensPanel />)
    expect(screen.getByText(TOKEN_LABELS.empty)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: TOKEN_LABELS.manage }))
    expect(store().showTokenManager).toBe(true)

    await user.click(screen.getByRole('button', { name: TOKEN_LABELS.addStarter }))
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      '色',
      '角丸',
      '線の太さ',
      '文字の大きさ',
    ])
    expect(section('角丸').getAllByRole('listitem')).toHaveLength(3)
  })

  it('基本セットをキーで追加すると、ボタンが消えた後も、パネルの中から操作を続けられる', async () => {
    const user = userEvent.setup()
    render(
      <div role="tabpanel">
        <TokensPanel />
      </div>
    )
    act(() => screen.getByRole('button', { name: TOKEN_LABELS.addStarter }).focus())
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('button', { name: TOKEN_LABELS.addStarter })).toBeNull()
    expect(screen.getByRole('tabpanel')).toContainElement(document.activeElement as HTMLElement)
  })

  it('用途の分からないものは「その他」に並べる', () => {
    store().addStarterTokens()
    store().addToken({ name: 'spacing/sm', collectionId: 'default', type: 'dimension' })
    render(<TokensPanel />)
    expect(section(TOKEN_LABELS.others).getByTitle('spacing/sm')).toHaveTextContent('spacing/sm')
  })

  it('行を押すと選んでいる要素に当たり、もう一度押すと外れて値は残る', async () => {
    const user = userEvent.setup()
    store().addStarterTokens()
    const rect = addRect()
    render(<TokensPanel />)
    expect(row('color/primary')).toHaveAttribute('aria-pressed', 'false')

    await user.click(row('color/primary'))
    expect(rect.fill).toBe('#2563eb')
    expect(rect.data?.tokenRefs?.fill).toBe(tokenNamed('color/primary')?.id)
    expect(row('color/primary')).toHaveAttribute('aria-pressed', 'true')

    await user.click(row('color/primary'))
    expect(rect.fill).toBe('#2563eb')
    expect(rect.data?.tokenRefs?.fill).toBeUndefined()
    expect(row('color/primary')).toHaveAttribute('aria-pressed', 'false')
  })

  it('色は、塗り・線・文字の色のどこに当てるかを選べる', async () => {
    const user = userEvent.setup()
    store().addStarterTokens()
    const rect = addRect()
    render(<TokensPanel />)
    const targets = within(screen.getByRole('group', { name: TOKEN_LABELS.applyTo }))
    expect(targets.getByRole('button', { name: '塗り' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(targets.getByRole('button', { name: '線' }))
    await user.click(row('color/danger'))
    expect(rect.stroke).toBe('#b91c1c')
    expect(rect.fill).toBe('#111111')
  })

  it('選んだ要素に無い項目は選べず、ある項目へ自動で移る', () => {
    store().addStarterTokens()
    select(new fabric.Line([0, 0, 50, 0], { stroke: '#000000', data: { id: 'line' } }))
    render(<TokensPanel />)
    const targets = within(screen.getByRole('group', { name: TOKEN_LABELS.applyTo }))
    expect(targets.getByRole('button', { name: '塗り' })).toBeDisabled()
    expect(targets.getByRole('button', { name: '線' })).toHaveAttribute('aria-pressed', 'true')
    expect(row('color/primary')).toBeEnabled()
    expect(row('radius/md')).toBeDisabled()
  })

  it('部品では、行を押せないことを伝える', () => {
    store().addStarterTokens()
    useCanvasStore.setState({
      selectedObjectProps: { kind: 'instance', componentId: 'c', opacity: 1 },
    })
    render(<TokensPanel />)
    expect(screen.getByText(TOKEN_LABELS.cannotApply)).toBeInTheDocument()
    expect(row('color/primary')).toBeDisabled()
  })

  it('何も選んでいないときは、行を押すと編集の小窓が開く', async () => {
    const user = userEvent.setup()
    store().addStarterTokens()
    render(<TokensPanel />)
    expect(screen.getByText(TOKEN_LABELS.selectHint)).toBeInTheDocument()
    await user.click(row('radius/md'))
    // 大きさは、明暗で分けずに1つの値で見せる
    const value = within(editor()!).getByRole('textbox', { name: TOKEN_LABELS.value })
    await user.clear(value)
    await user.type(value, '12{Enter}')
    expect(tokenNamed('radius/md')?.values).toEqual({ light: 12, dark: 12 })
    await user.click(row('radius/md'))
    expect(editor()).toBeNull()
  })

  it('明暗で値が違うものは、2つ見せて別々に変える', async () => {
    const user = userEvent.setup()
    store().addToken({
      name: 'radius/md',
      collectionId: 'default',
      type: 'dimension',
      values: { light: 4, dark: 8 },
    })
    render(<TokensPanel />)
    await user.click(row('radius/md'))
    const dark = within(editor()!).getByRole('textbox', { name: 'ダーク' })
    await user.clear(dark)
    await user.type(dark, '10{Enter}')
    expect(tokenNamed('radius/md')?.values).toEqual({ light: 4, dark: 10 })
  })

  it('「＋」で、いまの値からトークンを作って当て、名前をすぐ変えられる', async () => {
    const user = userEvent.setup()
    store().addStarterTokens()
    const rect = addRect()
    render(<TokensPanel />)
    await user.click(
      section('角丸').getByRole('button', { name: `${TOKEN_LABELS.createFromSelection}: 角丸` })
    )
    const token = tokenNamed('radius/custom-1')
    expect(token?.values).toEqual({ light: 6, dark: 6 })
    expect(rect.data?.tokenRefs?.cornerRadius).toBe(token?.id)

    // 名前の欄に移っているので、そのまま打てる。用途を表す先頭は残る
    expect(within(editor()!).getByRole('textbox', { name: TOKEN_LABELS.name })).toHaveFocus()
    await user.keyboard('card{Enter}')
    expect(tokenNamed('radius/card')?.id).toBe(token?.id)
  })

  it('何も選んでいなければ「＋」は既定の値で作る。名前を空にはできず、削除もできる', async () => {
    const user = userEvent.setup()
    store().addStarterTokens()
    render(<TokensPanel />)
    await user.click(
      section('線の太さ').getByRole('button', { name: `${TOKEN_LABELS.addToken}: 線の太さ` })
    )
    expect(tokenNamed('border/custom-1')?.values).toEqual({ light: 2, dark: 2 })
    const name = () => within(editor()!).getByRole('textbox', { name: TOKEN_LABELS.name })
    await user.clear(name())
    await user.keyboard('{Enter}')
    expect(name()).toHaveValue('custom-1')

    await user.click(within(editor()!).getByRole('button', { name: TOKEN_LABELS.remove }))
    expect(tokenNamed('border/custom-1')).toBeUndefined()
    expect(editor()).toBeNull()
  })

  it('作成を取り消してからやり直しても、小窓はまた開かない', async () => {
    const user = userEvent.setup()
    store().addStarterTokens()
    render(<TokensPanel />)
    const before = store().tokensData
    await user.click(
      section('角丸').getByRole('button', { name: `${TOKEN_LABELS.addToken}: 角丸` })
    )
    const after = store().tokensData
    expect(editor()).toBeInTheDocument()

    act(() => store().restoreTokens(before))
    expect(editor()).toBeNull()
    act(() => store().restoreTokens(after))
    expect(row('radius/custom-1')).toBeInTheDocument()
    expect(editor()).toBeNull()
  })

  it('キーで開いた小窓を閉じると「＋」へ戻り、キーで消すと次の行へ移る', async () => {
    const user = userEvent.setup()
    store().addStarterTokens()
    render(<TokensPanel />)
    const add = section('角丸').getByRole('button', { name: `${TOKEN_LABELS.addToken}: 角丸` })
    act(() => add.focus())
    await user.keyboard('{Enter}')
    expect(within(editor()!).getByRole('textbox', { name: TOKEN_LABELS.name })).toHaveFocus()
    // 1度目の Esc は入力をやめ、2度目で閉じる
    await user.keyboard('{Escape}{Escape}')
    expect(editor()).toBeNull()
    expect(add).toHaveFocus()

    act(() => screen.getByRole('button', { name: 'radius/smを編集' }).focus())
    await user.keyboard('{Enter}')
    act(() => within(editor()!).getByRole('button', { name: TOKEN_LABELS.remove }).focus())
    await user.keyboard('{Enter}')
    expect(tokenNamed('radius/sm')).toBeUndefined()
    expect(screen.getByRole('button', { name: 'radius/mdを編集' })).toHaveFocus()
  })

  it('区画の最後の1つをキーで消すと、見出しの「＋」へ移る', async () => {
    const user = userEvent.setup()
    store().addToken({ name: 'color/only', collectionId: 'default', type: 'color' })
    store().addToken({ name: 'radius/only', collectionId: 'default', type: 'dimension' })
    // 見出しには、当てる先の切り替えも並ぶ
    addRect()
    render(<TokensPanel />)
    act(() => screen.getByRole('button', { name: 'color/onlyを編集' }).focus())
    await user.keyboard('{Enter}')
    act(() => within(editor()!).getByRole('button', { name: TOKEN_LABELS.remove }).focus())
    await user.keyboard('{Enter}')
    expect(tokenNamed('color/only')).toBeUndefined()
    expect(
      section('色').getByRole('button', { name: `${TOKEN_LABELS.createFromSelection}: 色` })
    ).toHaveFocus()
  })

  it('使っているトークンを消すと、案内も当てる前に戻る', () => {
    store().addStarterTokens()
    addRect()
    render(<TokensPanel />)
    expect(screen.getByText(TOKEN_LABELS.applyHint)).toBeInTheDocument()
    const { id } = tokenNamed('color/primary')!
    act(() => store().bindObjectProperty('fill', id))
    expect(screen.getByText(TOKEN_LABELS.releaseHint)).toBeInTheDocument()
    act(() => store().removeToken(id))
    expect(screen.getByText(TOKEN_LABELS.applyHint)).toBeInTheDocument()
  })

  it('大きさは、その用途で使える範囲に収める', async () => {
    const user = userEvent.setup()
    store().addStarterTokens()
    // ほかのツールのファイルからは、負の値も入る
    store().addToken({
      name: 'font/minus',
      collectionId: 'default',
      type: 'dimension',
      values: { light: -5, dark: -5 },
    })
    render(<TokensPanel />)
    expect(row('font/minus').querySelector('svg')).toHaveAttribute('width', '8')

    await user.click(row('font/title'))
    const value = within(editor()!).getByRole('textbox', { name: TOKEN_LABELS.value })
    await user.clear(value)
    await user.type(value, '99999{Enter}')
    expect(tokenNamed('font/title')?.values).toEqual({ light: 400, dark: 400 })
  })

  it('要素を動かしている間は、パネルを描き直さない', () => {
    store().addStarterTokens()
    addRect()
    const onRender = vi.fn()
    render(
      <Profiler id="panel" onRender={onRender}>
        <TokensPanel />
      </Profiler>
    )
    onRender.mockClear()
    const move = (left: number) =>
      useCanvasStore.setState((s) => ({ selectedObjectProps: { ...s.selectedObjectProps, left } }))
    act(() => move(10))
    act(() => move(20))
    expect(onRender).not.toHaveBeenCalled()
  })
})
