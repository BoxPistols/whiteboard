import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockFocusVisible } from '@/tests/focusVisible'
import TokenManagerModal from '../TokenManagerModal'
import { useCanvasStore } from '@/lib/store'
import {
  createEmptyTokensData,
  describeImport,
  describeUnclearMode,
  MODE_LABELS,
  TOKEN_LABELS,
} from '@/lib/tokens/tokenConstants'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'

const store = () => useCanvasStore.getState()
const visible = () => withoutRemoved(store().tokensData)
const tokenNamed = (name: string) => visible().tokens.find((t) => t.name === name)
const names = () => visible().tokens.map((t) => t.name)
const collectionNames = () => visible().collections.map((c) => c.name)
// 名前の欄にその名前が入っている行
const rowOf = (name: string) => within(screen.getByDisplayValue(name).closest('[role=row]')!)
const group = (name: string) => within(screen.getByRole('rowgroup', { name }))
const retype = async (user: ReturnType<typeof userEvent.setup>, el: HTMLElement, text: string) => {
  await user.clear(el)
  await user.type(el, `${text}{Enter}`)
}
const importText = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  const input = screen
    .getAllByLabelText(TOKEN_LABELS.importDTCG)
    .find((el): el is HTMLInputElement => el instanceof HTMLInputElement)!
  // jsdom の File は中身を読み出せないため、読み出しだけを補う
  const file = new File([text], 'test.json', { type: 'application/json' })
  await user.upload(input, Object.assign(file, { text: () => Promise.resolve(text) }))
}

describe('TokenManagerModal', () => {
  beforeEach(() => {
    useCanvasStore.setState({
      tokensData: createEmptyTokensData(),
      showTokenManager: true,
      theme: 'light',
    })
    store().addStarterTokens()
  })
  afterEach(() => vi.restoreAllMocks())

  it('名前・種類・ライト・ダークを列にし、コレクションごとにまとめる', () => {
    render(<TokenManagerModal />)
    expect(
      screen
        .getAllByRole('columnheader')
        .map((el) => el.textContent)
        .slice(0, 4)
    ).toEqual(['名前', '種類', 'ライト', 'ダーク'])
    expect(group('基本').getAllByLabelText('名前')).toHaveLength(names().length)
    // モードを増やす操作は置かない。最初からある2つは消せない
    expect(screen.queryByRole('button', { name: 'ダークを削除' })).toBeNull()
  })

  it('明暗の値を別々に変える', async () => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    const row = rowOf('color/primary')
    await retype(user, row.getByLabelText('color/primary ダーク 色の番号（HEX）'), '#112233')
    expect(tokenNamed('color/primary')?.values.light).toBe('#2563eb')
    expect(tokenNamed('color/primary')?.values.dark).toMatch(/^#112233$/i)

    await retype(user, rowOf('radius/md').getByLabelText('radius/md ライト'), '10')
    expect(tokenNamed('radius/md')?.values).toEqual({ light: 10, dark: 8 })
  })

  it('色として読めない番号は受け付けず、元の番号を見せる', async () => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    const hex = () => screen.getByLabelText('color/primary ライト 色の番号（HEX）')
    await retype(user, hex(), 'zzz')
    expect(hex()).toHaveValue('#2563EB')
    expect(tokenNamed('color/primary')?.values.light).toBe('#2563eb')
  })

  it('名前が重なると番号を付け、欄にも付いた後の名前を出す', async () => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    await retype(user, screen.getByDisplayValue('color/surface'), 'color/primary')
    expect(names().slice(0, 2)).toEqual(['color/primary', 'color/primary-2'])
    expect(screen.getByDisplayValue('color/primary-2')).toBeInTheDocument()

    // 空にはできず、元の名前に戻る
    await retype(user, screen.getByDisplayValue('radius/md'), ' ')
    expect(screen.getByDisplayValue('radius/md')).toBeInTheDocument()
  })

  it('種類を変えると、色と大きさの間では使える値に入れ替わり、大きさと数値の間では残る', async () => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    await user.selectOptions(rowOf('radius/lg').getByLabelText('種類'), '数値')
    expect(tokenNamed('radius/lg')).toMatchObject({ type: 'number', values: { light: 16 } })
    await user.selectOptions(rowOf('radius/lg').getByLabelText('種類'), '色')
    expect(tokenNamed('radius/lg')?.type).toBe('color')
    expect(tokenNamed('radius/lg')?.values.light).toMatch(/^#/)
    await user.selectOptions(rowOf('radius/lg').getByLabelText('種類'), '大きさ')
    expect(tokenNamed('radius/lg')).toMatchObject({ type: 'dimension', values: { light: 8 } })
  })

  it('トークンを足すと名前の欄に移り、削除もできる', async () => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    await user.click(group('基本').getByRole('button', { name: TOKEN_LABELS.addToken }))
    await user.click(screen.getByRole('menuitem', { name: '角丸' }))
    const name = screen.getByDisplayValue('radius/custom-1')
    expect(name).toHaveFocus()
    // 用途を表す先頭は残し、続きだけを打ち替える
    await user.keyboard('card{Enter}')
    expect(names()).toContain('radius/card')

    await user.click(screen.getByRole('button', { name: 'radius/cardを削除' }))
    expect(names()).not.toContain('radius/card')
  })

  it('コレクションを足し、改名し、空ならそのまま消せる', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    render(<TokenManagerModal />)
    await user.click(screen.getByRole('button', { name: TOKEN_LABELS.addCollection }))
    expect(screen.getByDisplayValue(TOKEN_LABELS.newCollectionName)).toHaveFocus()
    await user.keyboard('余白{Enter}')
    expect(collectionNames()).toEqual(['Default', '余白'])

    await user.click(screen.getByRole('button', { name: '余白を削除' }))
    expect(collectionNames()).toEqual(['Default'])
    expect(confirm).not.toHaveBeenCalled()
  })

  it('中身のあるコレクションは、確かめてから消す', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<TokenManagerModal />)
    const before = names()
    await user.click(screen.getByRole('button', { name: '基本を削除' }))
    expect(names()).toEqual(before)
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('基本'))

    confirm.mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: '基本を削除' }))
    expect(names()).toEqual([])
    // 1つも無くなったら、基本セットを入れ直せる
    await user.click(screen.getByRole('button', { name: TOKEN_LABELS.addStarter }))
    expect(names()).toEqual(before)
  })

  it('ほかのツールの JSON を読み込み、読み込んだ数と省いた数を出す', async () => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    const id = tokenNamed('color/primary')?.id
    await importText(
      user,
      JSON.stringify({
        color: {
          $type: 'color',
          primary: { $value: '#abcdef' },
          link: { $value: '{color.primary}' },
        },
        shadow: { card: { $type: 'shadow', $value: { blur: '4px' } } },
      })
    )
    // 明暗のどちらの値か分からないファイルは、いまある値を変える前に確かめる
    const before = tokenNamed('color/primary')?.values
    expect(await screen.findByRole('alert')).toHaveTextContent(describeUnclearMode(1))
    expect(tokenNamed('color/primary')?.values).toEqual(before)
    await user.click(screen.getByRole('button', { name: MODE_LABELS.dark }))
    expect(await screen.findByRole('status')).toHaveTextContent(describeImport(2, 1))
    expect(tokenNamed('color/primary')).toMatchObject({
      id,
      values: { light: before?.light, dark: '#abcdef' },
    })
    expect(tokenNamed('color/link')?.values.light).toBe('#abcdef')
  })

  it('確かめている途中でやめると、いまのトークンは変わらない', async () => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    const before = store().tokensData
    await importText(user, '{"color":{"primary":{"$type":"color","$value":"#abcdef"}}}')
    await user.click(await screen.findByRole('button', { name: TOKEN_LABELS.cancelImport }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(store().tokensData).toBe(before)
  })

  it.each([MODE_LABELS.dark, TOKEN_LABELS.cancelImport])(
    'キーで「%s」と答えると、消えた欄のすぐ後ろのボタンから続けられる',
    async (answer) => {
      mockFocusVisible(true)
      const user = userEvent.setup()
      render(<TokenManagerModal />)
      await importText(user, '{"color":{"primary":{"$type":"color","$value":"#abcdef"}}}')
      const button = await screen.findByRole('button', { name: answer })
      act(() => button.focus())
      await user.keyboard('{Enter}')
      expect(screen.getByRole('button', { name: TOKEN_LABELS.importDTCG })).toHaveFocus()
    }
  )

  it.each([
    ['壊れた JSON', '{"color": '],
    ['トークンの無い JSON', '{"name": "app", "version": 1}'],
  ])('%sでは、その場にエラーを出し、いまのトークンは変えない', async (_, text) => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    const before = store().tokensData
    await importText(user, text)
    expect(await screen.findByRole('alert')).toHaveTextContent(TOKEN_LABELS.importError)
    expect(store().tokensData).toBe(before)
  })

  it('読み込みで増えたモードは列が増え、それだけは消せる', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    act(() => {
      const { modes, tokens, ...data } = store().tokensData
      store().setTokensData({
        ...data,
        modes: [...modes, { id: 'contrast', name: '高コントラスト' }],
        tokens: tokens.map((t) => ({ ...t, values: { ...t.values, contrast: t.values.light } })),
      })
    })
    render(<TokenManagerModal />)
    expect(screen.getByLabelText('radius/md 高コントラスト')).toHaveValue('8')
    await user.click(screen.getByRole('button', { name: '高コントラストを削除' }))
    expect(visible().modes.map((m) => m.id)).toEqual(['light', 'dark'])
    expect(screen.queryByLabelText('radius/md 高コントラスト')).toBeNull()
  })

  it('打ちかけの値は Esc で取り消され、画面は閉じない', async () => {
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    const value = screen.getByLabelText('radius/md ライト')
    await user.clear(value)
    await user.type(value, '99')
    fireEvent.keyDown(value, { key: 'Escape' })
    expect(value).toHaveValue('8')
    expect(tokenNamed('radius/md')?.values.light).toBe(8)
    expect(store().showTokenManager).toBe(true)
  })

  it('Enter で確定した後の Tab は、一覧の先頭ではなく、次の欄へ進む', async () => {
    // jsdom は配置を計算しないため、見えている要素として扱わせる
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body)
    const user = userEvent.setup()
    render(<TokenManagerModal />)
    await retype(user, screen.getByLabelText('radius/md ライト'), '10')
    await user.tab()
    expect(screen.getByLabelText('radius/md ダーク')).toHaveFocus()
    vi.restoreAllMocks()
  })

  it('キーで消すと、隣の行の名前へ移る', async () => {
    const user = userEvent.setup()
    store().addCollection('余白')
    render(<TokenManagerModal />)
    const pressRemove = async (name: string) => {
      act(() => screen.getByRole('button', { name: `${name}を削除` }).focus())
      await user.keyboard('{Enter}')
    }
    await pressRemove('radius/md')
    expect(names()).not.toContain('radius/md')
    expect(screen.getByDisplayValue('radius/lg')).toHaveFocus()
    await pressRemove('余白')
    expect(screen.getByDisplayValue('基本')).toHaveFocus()
  })
})
