import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fabric } from 'fabric'
import AssetsPanel from '../AssetsPanel'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { createLayersFor } from '@/lib/editor/layerFactory'
import { readSelectionProps } from '@/lib/editor/objectProps'
import { selectObjects } from '@/lib/editor/objectGraph'
import { useCanvasStore, type CanvasStore } from '@/lib/store'
import { createDrag } from '@/tests/drag'
import { mockFocusVisible } from '@/tests/focusVisible'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  migrateToIndexedDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))
// jsdom には 2D 描画が無いため、絵は保存済みのものをそのまま使う
vi.mock('../library/useThumbnail', () => ({
  useThumbnail: ({ thumbnail }: { thumbnail: string }) => thumbnail,
}))

const store = () => useCanvasStore.getState()
const setState = (state: Partial<CanvasStore>) => act(() => useCanvasStore.setState(state))
const names = () => store().components.map((c) => c.name)
const card = (name: string) => screen.getByRole('button', { name: `${name}を置く` })
const cards = () => screen.queryAllByRole('listitem')
const moreButton = (name: string) =>
  within(screen.getByRole('group', { name })).getByRole('button', { name: '操作' })
const menuItems = () =>
  within(screen.getByRole('menu'))
    .getAllByRole('menuitem')
    .map((el) => el.textContent)
const menuItem = (name: string) => screen.getByRole('menuitem', { name })

const define = (name: string, variants: string[] = []): ComponentDefinition => {
  const content = {
    node: { type: 'group', objects: [{ type: 'rect', width: 80, height: 40 }] },
    width: 80,
    height: 40,
    thumbnail: 'data:image/svg+xml,',
  }
  return {
    ...content,
    id: `id-${name}`,
    name,
    version: 1,
    lockAspect: false,
    ...(variants.length > 0 && {
      variants: variants.map((v) => ({ ...content, id: `variant-${v}`, name: v })),
    }),
  }
}

let canvas: fabric.Canvas
const instances = () => canvas.getObjects().filter((o) => o.data?.type === 'instance')

const editingOf = (componentId: string) => ({
  componentId,
  pageId: 'p1',
  baselineIds: [],
  layerName: '',
  instance: { id: 'x', left: 0, top: 0, angle: 0, opacity: 1, flipX: false, flipY: false },
})

describe('AssetsPanel', () => {
  beforeEach(() => {
    vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
    canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    useCanvasStore.setState({
      fabricCanvas: canvas,
      pages: [{ id: 'p1', name: 'ページ 1', canvasData: null, layers: [] }],
      currentPageId: 'p1',
      layers: [],
      components: [],
      componentEdit: null,
      selectedObjectProps: null,
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    useCanvasStore.setState({ fabricCanvas: null })
  })

  it('1つも無いときは、作り方を案内する', () => {
    render(<AssetsPanel />)
    expect(screen.getByText(/要素を選んで「部品にする」を押すと/)).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  it('新しく作ったものから順に並べ、バリアントがあれば種類の数を添える', () => {
    setState({ components: [define('ボタン'), define('カード', ['選択中'])] })
    render(<AssetsPanel />)
    expect(cards().map((el) => within(el).getAllByRole('button')[0].ariaLabel)).toEqual([
      'カードを置く',
      'ボタンを置く',
    ])
    expect(within(cards()[0]).getByTitle('バリアント')).toHaveTextContent('2')
    expect(within(cards()[1]).queryByTitle('バリアント')).toBeNull()
  })

  it('選んだ要素を部品にする。押せないときは、理由を添える', async () => {
    const user = userEvent.setup()
    const rect = new fabric.Rect({ width: 100, height: 50 })
    rect.data = { id: 'rect' }
    canvas.add(rect)
    setState({ layers: createLayersFor(rect) })
    render(<AssetsPanel />)
    const create = screen.getByRole('button', { name: '部品にする' })
    const select = (obj: fabric.Object) => {
      selectObjects(canvas, [obj])
      setState({ selectedObjectProps: readSelectionProps(obj) })
    }
    expect(create).toBeDisabled()
    expect(create).toHaveAttribute('title', '要素を選ぶと使えます')

    select(rect)
    expect(create).toBeEnabled()
    expect(create).not.toHaveAttribute('title')
    setState({ componentEdit: editingOf('other') })
    expect(create).toBeDisabled()
    expect(create).toHaveAttribute('title', '編集を終えると使えます')
    setState({ componentEdit: null })
    expect(create).toBeEnabled()

    await user.click(create)
    await waitFor(() => expect(cards()).toHaveLength(1))
    select(instances()[0])
    expect(create).toBeDisabled()
    expect(create).toHaveAttribute('title', 'すでに部品です')
  })

  it('カードを押すとボードに置く', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン')] })
    render(<AssetsPanel />)
    await user.click(card('ボタン'))
    await waitFor(() => expect(instances()).toHaveLength(1))
    expect(instances()[0].data?.componentId).toBe('id-ボタン')
    // 続けて押した Space で、もう1つ置いてしまわないようにする
    expect(card('ボタン')).not.toHaveFocus()
  })

  it.each(['mouse', 'touch'] as const)(
    'カードを引いて（%s）ボードの上で離すと、離した所に置く。パネルの上なら置かない',
    async (pointerType) => {
      // 左に 200px のパネルがあり、ボードは半分の大きさで見えているとき
      const board = store().fabricCanvas!
      board.setViewportTransform([0.5, 0, 0, 0.5, 0, 0])
      vi.spyOn(board.getSelectionElement(), 'getBoundingClientRect').mockReturnValue(
        new DOMRect(200, 0, 800, 600)
      )
      setState({ components: [define('ボタン')] })
      render(<AssetsPanel />)
      const { drag } = createDrag(pointerType)
      await drag(card('ボタン'), { x: 50, y: 100 }, { x: 150, y: 110 })
      await drag(card('ボタン'), { x: 50, y: 100 }, { x: 400, y: 110 })
      await waitFor(() => expect(instances()).toHaveLength(1))
      // 離した所が、80×40 の部品の真ん中になる
      expect(instances()[0]).toMatchObject({ left: 400 - 40, top: 220 - 20 })
    }
  )

  it('「…」と右クリックで、同じメニューを出す', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン')] })
    render(<AssetsPanel />)
    const expected = ['元の部品を編集', 'バリアントを追加', '名前を変える', '削除']

    await user.click(moreButton('ボタン'))
    expect(menuItems()).toEqual(expected)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()

    fireEvent.contextMenu(card('ボタン'), { clientX: 10, clientY: 10 })
    expect(menuItems()).toEqual(expected)
  })

  it('開いたメニューの上で右クリックしても、もう1つ開かない', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン')] })
    render(<AssetsPanel />)
    await user.click(moreButton('ボタン'))
    fireEvent.contextMenu(menuItem('削除'))
    expect(screen.getAllByRole('menu')).toHaveLength(1)
  })

  it('バリアントがあるときは、選んで置ける', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン', ['選択中'])] })
    render(<AssetsPanel />)
    const menu = moreButton('ボタン')
    await user.click(menu)
    expect(menuItems().slice(0, 2)).toEqual(['標準を置く', '選択中を置く'])

    await user.click(menuItem('選択中を置く'))
    await waitFor(() => expect(instances()).toHaveLength(1))
    expect(instances()[0].data?.variantId).toBe('variant-選択中')

    await user.click(menu)
    await user.click(menuItem('標準を置く'))
    await waitFor(() => expect(instances()).toHaveLength(2))
    expect(instances()[1].data?.variantId).toBeUndefined()
  })

  it('長い名前のバリアントは、文末が読めるように名前を短くして並べる', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン', ['マウスを重ねて押している間の見た目'])] })
    render(<AssetsPanel />)
    await user.click(moreButton('ボタン'))
    expect(menuItems()[1]).toBe('マウスを重ねて押している…を置く')
  })

  it('メニューから、編集とバリアントの追加を始める', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン')] })
    render(<AssetsPanel />)
    const menu = moreButton('ボタン')
    await user.click(menu)
    await user.click(menuItem('バリアントを追加'))
    await waitFor(() => expect(store().componentEdit?.newVariantName).toBe('バリアント 2'))
    await act(() => store().cancelComponentEdit())

    await user.click(menu)
    await user.click(menuItem('元の部品を編集'))
    await waitFor(() => expect(store().componentEdit?.componentId).toBe('id-ボタン'))
    expect(store().componentEdit?.newVariantName).toBeUndefined()
  })

  it('部品の編集中は、編集と追加を押せず、編集している部品は置けない', async () => {
    const user = userEvent.setup()
    setState({
      components: [define('ボタン', ['選択中']), define('アイコン')],
      componentEdit: editingOf('id-ボタン'),
    })
    render(<AssetsPanel />)
    expect(card('ボタン')).toHaveAttribute('aria-disabled', 'true')
    await user.click(card('ボタン'))
    expect(instances()).toHaveLength(0)

    await user.click(moreButton('ボタン'))
    ;['選択中を置く', '元の部品を編集', 'バリアントを追加', '削除'].forEach((name) =>
      expect(menuItem(name)).toBeDisabled()
    )
    expect(menuItem('名前を変える')).toBeEnabled()
    await user.keyboard('{Escape}')

    await user.click(moreButton('アイコン'))
    expect(menuItem('元の部品を編集')).toBeDisabled()
    expect(menuItem('削除')).toBeEnabled()
    await user.keyboard('{Escape}')
    await user.click(card('アイコン'))
    await waitFor(() => expect(instances()).toHaveLength(1))
  })

  it('名前をその場で変える。Esc でやめ、空なら変えない', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン')] })
    render(<AssetsPanel />)
    const startRenaming = async () => {
      await user.click(screen.getByRole('button', { name: '操作' }))
      await user.click(menuItem('名前を変える'))
      return screen.getByRole('textbox', { name: '名前を変える' })
    }

    const input = await startRenaming()
    expect(input).toHaveFocus()
    await user.clear(input)
    await user.type(input, ' 決定 {Enter}')
    expect(names()).toEqual(['決定'])
    expect(card('決定')).toBeInTheDocument()

    await user.type(await startRenaming(), 'x{Escape}')
    expect(names()).toEqual(['決定'])

    await user.clear(await startRenaming())
    await user.keyboard('{Enter}')
    expect(names()).toEqual(['決定'])
    expect(screen.queryByRole('textbox')).toBeNull()

    await user.dblClick(screen.getByText('決定'))
    expect(screen.getByRole('textbox', { name: '名前を変える' })).toHaveFocus()
  })

  it('名前を打った後、そのままカードを押して置いても、取り消しは1つずつ', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン'), define('カード')] })
    store().clearHistory()
    store().saveHistory()
    render(<AssetsPanel />)
    await user.dblClick(screen.getByText('ボタン'))
    await user.keyboard('決定')
    await user.click(card('カード'))
    await waitFor(() => expect(instances()).toHaveLength(1))
    expect(store().history.map((h) => h.components[0].name)).toEqual(['ボタン', '決定', '決定'])
  })

  // フォーカスを失うと、次の Tab がボードの操作になり、キーだけではパネルに戻れない
  it('キーだけで名前を変えたり消したりした後も、フォーカスをパネルに残す', async () => {
    const user = userEvent.setup()
    mockFocusVisible(true)
    setState({ components: [define('一覧'), define('カード'), define('ボタン')] })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<AssetsPanel />)
    const choose = async (name: string) => {
      await user.keyboard('{Enter}')
      act(() => menuItem(name).focus())
      await user.keyboard('{Enter}')
    }
    await user.tab()
    await user.tab()
    expect(moreButton('ボタン')).toHaveFocus()

    await choose('名前を変える')
    await user.keyboard('決定{Enter}')
    expect(moreButton('決定')).toHaveFocus()
    await choose('名前を変える')
    await user.keyboard('{Escape}')
    expect(moreButton('決定')).toHaveFocus()

    await choose('削除')
    expect(moreButton('カード')).toHaveFocus()
    await user.tab()
    await user.tab()
    await choose('削除')
    expect(names()).toEqual(['カード'])
    expect(moreButton('カード')).toHaveFocus()
  })

  it('消す前に、使っている数を添えて確かめる', async () => {
    const user = userEvent.setup()
    setState({ components: [define('ボタン'), define('アイコン')] })
    await store().insertInstance('id-ボタン')
    await store().insertInstance('id-ボタン')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<AssetsPanel />)
    const remove = async (name: string) => {
      await user.click(moreButton(name))
      await user.click(menuItem('削除'))
    }

    await remove('ボタン')
    expect(confirm.mock.lastCall?.[0]).toContain(
      '「ボタン」を削除しますか？ボードで2個使っています。'
    )
    expect(names()).toEqual(['ボタン', 'アイコン'])

    confirm.mockReturnValue(true)
    await remove('アイコン')
    expect(confirm.mock.lastCall?.[0]).toBe('「アイコン」を削除しますか？')
    await remove('ボタン')
    expect(names()).toEqual([])
    expect(instances()).toHaveLength(2)
  })

  describe('検索', () => {
    const many = ['ボタン', 'カード', '見出し', 'アイコン', 'Header', '入力欄', '一覧']
    const visible = () =>
      cards().map((el) => within(el).getAllByRole('button')[0].ariaLabel?.replace('を置く', ''))

    it('7件から検索欄を出す', () => {
      setState({ components: many.slice(1).map((name) => define(name)) })
      const { unmount } = render(<AssetsPanel />)
      expect(screen.queryByRole('searchbox')).toBeNull()
      unmount()
      setState({ components: many.map((name) => define(name)) })
      render(<AssetsPanel />)
      expect(screen.getByRole('searchbox', { name: '部品を探す' })).toBeInTheDocument()
    })

    it('名前で絞り込む。ひらがな・全角・大文字の違いは問わない', async () => {
      const user = userEvent.setup()
      setState({ components: many.map((name) => define(name)) })
      render(<AssetsPanel />)
      const field = screen.getByRole('searchbox')
      await user.type(field, 'ぼたん')
      expect(visible()).toEqual(['ボタン'])
      // 変換の途中で末尾に残るローマ字では、結果を変えない
      fireEvent.change(field, { target: { value: 'ぼｔ' } })
      expect(visible()).toEqual(['ボタン'])

      await user.click(screen.getByRole('button', { name: '検索をやめる' }))
      expect(cards()).toHaveLength(many.length)
      expect(field).toHaveFocus()

      await user.type(field, 'ｈｅａ')
      expect(visible()).toEqual(['Header'])
      await user.type(field, 'x')
      expect(screen.getByText('見つかりません')).toBeInTheDocument()
    })

    it('Esc で絞り込みを外す。変換をやめるための Esc では外さない', async () => {
      const user = userEvent.setup()
      setState({ components: many.map((name) => define(name)) })
      render(<AssetsPanel />)
      const field = screen.getByRole('searchbox')
      await user.type(field, 'カ')
      const composing = createEvent.keyDown(field, { key: 'Escape', isComposing: true })
      fireEvent(field, composing)
      expect(field).toHaveValue('カ')
      await user.keyboard('{Escape}')
      expect(field).toHaveValue('')
    })

    it('絞り込んだまま件数が減っても、検索欄は残る', async () => {
      const user = userEvent.setup()
      setState({ components: many.map((name) => define(name)) })
      render(<AssetsPanel />)
      await user.type(screen.getByRole('searchbox'), 'ボタン')
      setState({ components: [define('ボタン')] })
      expect(screen.getByRole('searchbox')).toHaveValue('ボタン')
    })
  })
})
