import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fabric } from 'fabric'
import VariantControl from '../controls/VariantControl'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { selectObjects } from '@/lib/editor/objectGraph'
import { useCanvasStore } from '@/lib/store'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  migrateToIndexedDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const content = {
  node: { type: 'group', objects: [{ type: 'rect', width: 80, height: 40 }] },
  width: 80,
  height: 40,
  thumbnail: 'data:,',
}
const definition: ComponentDefinition = {
  ...content,
  id: 'button',
  name: 'ボタン',
  version: 1,
  lockAspect: false,
  variants: [
    { ...content, id: 'hover', name: '選択中' },
    { ...content, id: 'off', name: '押せない' },
  ],
}

const store = () => useCanvasStore.getState()
const variantNames = () => store().components[0].variants?.map((v) => v.name)
const trigger = () => screen.getByRole('button', { name: 'バリアント' })
const menuTexts = () =>
  [...screen.getByRole('menu').querySelectorAll('button')].map((el) => el.textContent)
const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(trigger())
  await user.click(within(screen.getByRole('menu')).getByText(name))
}

// jsdom は、Enter で押したときの :focus-visible を見分けられないため、キーで操作していることにする
const pretendKeyboard = () => {
  const { matches } = Element.prototype
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
    return selector === ':focus-visible' || matches.call(this, selector)
  })
}

let canvas: fabric.Canvas
const current = () => canvas.getActiveObject()

describe('VariantControl', () => {
  beforeEach(async () => {
    vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
    canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    useCanvasStore.setState({
      fabricCanvas: canvas,
      layers: [],
      components: [definition],
      componentEdit: null,
    })
    await store().insertInstance('button', undefined, 'hover')
  })
  afterEach(() => {
    vi.restoreAllMocks()
    useCanvasStore.setState({ fabricCanvas: null })
  })

  it('標準では、切り替えと追加だけを出す', async () => {
    const user = userEvent.setup()
    render(<VariantControl componentId="button" />)
    await user.click(trigger())
    expect(menuTexts()).toEqual(['標準', '選択中', '押せない', 'バリアントを追加'])
    expect(screen.getByRole('menuitemcheckbox', { name: '標準' })).toBeChecked()
  })

  it('バリアントを選んでいるときは、改名と削除も出す', async () => {
    const user = userEvent.setup()
    render(<VariantControl componentId="button" variantId="hover" />)
    expect(trigger()).toHaveTextContent('選択中')
    await user.click(trigger())
    expect(menuTexts()).toEqual([
      '標準',
      '選択中',
      '押せない',
      'バリアントを追加',
      '選択中の名前を変える',
      '選択中を削除',
    ])
  })

  it('まとめて選んだ部品の見た目がそろっていないときは「混在」と示し、どれかを選ぶとそろう', async () => {
    const user = userEvent.setup()
    await store().insertInstance('button')
    selectObjects(canvas, canvas.getObjects())
    render(<VariantControl componentId="button" isMixed />)
    expect(trigger()).toHaveTextContent('混在')
    await user.click(trigger())
    expect(menuTexts()).toEqual(['標準', '選択中', '押せない', 'バリアントを追加'])
    expect(screen.getByRole('menuitemcheckbox', { name: '標準' })).not.toBeChecked()
    await user.click(within(screen.getByRole('menu')).getByText('押せない'))
    await waitFor(() =>
      expect(canvas.getObjects().map((o) => o.data?.variantId)).toEqual(['off', 'off'])
    )
  })

  it('長い名前は、文末の「を削除」などが読めるように短くする', async () => {
    const user = userEvent.setup()
    store().renameVariant('button', 'hover', 'マウスを重ねて押している間の見た目')
    render(<VariantControl componentId="button" variantId="hover" />)
    await user.click(trigger())
    expect(menuTexts()).toEqual([
      '標準',
      'マウスを重ねて押している…',
      '押せない',
      'バリアントを追加',
      'マウスを重ねて押している…の名前を変える',
      'マウスを重ねて押している…を削除',
    ])
  })

  it('選んだ見た目に切り替える', async () => {
    const user = userEvent.setup()
    render(<VariantControl componentId="button" variantId="hover" />)
    await choose(user, '押せない')
    await waitFor(() => expect(current()?.data?.variantId).toBe('off'))
    await choose(user, '標準')
    await waitFor(() => expect(current()?.data?.variantId).toBeUndefined())
  })

  it('ボタンの場所で名前を変える。Esc でやめ、空なら変えない', async () => {
    const user = userEvent.setup()
    render(<VariantControl componentId="button" variantId="hover" />)
    const startRenaming = async () => {
      await choose(user, `${variantNames()?.[0]}の名前を変える`)
      return screen.getByRole('textbox', { name: 'バリアントの名前' })
    }
    const input = await startRenaming()
    expect(input).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'バリアント' })).toBeNull()
    await user.clear(input)
    await user.type(input, ' ホバー {Enter}')
    expect(variantNames()).toEqual(['ホバー', '押せない'])
    expect(trigger()).toHaveTextContent('ホバー')

    await user.type(await startRenaming(), 'x{Escape}')
    expect(variantNames()).toEqual(['ホバー', '押せない'])
    await user.clear(await startRenaming())
    await user.keyboard('{Enter}')
    expect(variantNames()).toEqual(['ホバー', '押せない'])
    expect(trigger()).toBeInTheDocument()
  })

  it('名前を変えたことを、すぐに履歴へ残す', async () => {
    const user = userEvent.setup()
    store().clearHistory()
    store().saveHistory()
    render(<VariantControl componentId="button" variantId="hover" />)
    await choose(user, '選択中の名前を変える')
    await user.keyboard('ホバー{Enter}')
    expect(store().history.map((h) => h.components[0].variants?.[0].name)).toEqual([
      '選択中',
      'ホバー',
    ])
  })

  it('キーだけで名前を変えた後は、元のボタンへフォーカスを戻す', async () => {
    const user = userEvent.setup()
    pretendKeyboard()
    render(<VariantControl componentId="button" variantId="hover" />)
    await user.tab()
    await user.keyboard('{Enter}')
    act(() => screen.getByRole('menuitem', { name: '選択中の名前を変える' }).focus())
    await user.keyboard('{Enter}')
    await user.keyboard('ホバー{Enter}')
    expect(variantNames()).toEqual(['ホバー', '押せない'])
    expect(trigger()).toHaveFocus()
  })

  it('改名の途中で別の見た目に移ったら、入力欄を閉じる', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<VariantControl componentId="button" variantId="hover" />)
    await choose(user, '選択中の名前を変える')
    rerender(<VariantControl componentId="button" variantId="off" />)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(trigger()).toHaveTextContent('押せない')
  })

  it('確かめてから削除し、使っていたものは標準に戻る', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<VariantControl componentId="button" variantId="hover" />)
    await choose(user, '選択中を削除')
    expect(confirm).toHaveBeenCalledWith(
      '「選択中」を削除しますか？使っているものは「標準」に戻ります。'
    )
    expect(variantNames()).toEqual(['選択中', '押せない'])

    confirm.mockReturnValue(true)
    await choose(user, '選択中を削除')
    await waitFor(() => expect(variantNames()).toEqual(['押せない']))
    await waitFor(() => expect(current()?.data?.variantId).toBeUndefined())
    expect(trigger()).toHaveTextContent('標準')
  })

  it('部品の編集中は、切り替えだけを出す', async () => {
    const user = userEvent.setup()
    render(<VariantControl componentId="button" variantId="hover" />)
    act(() =>
      useCanvasStore.setState({
        componentEdit: {
          componentId: 'other',
          pageId: 'p1',
          baselineIds: [],
          layerName: '',
          instance: { id: 'x', left: 0, top: 0, angle: 0, opacity: 1, flipX: false, flipY: false },
        },
      })
    )
    await user.click(trigger())
    expect(menuTexts()).toEqual(['標準', '選択中', '押せない'])
  })
})
