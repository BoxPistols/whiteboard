import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { fabric } from 'fabric'
import ComponentEditBanner from '../ComponentEditBanner'
import { boxToScreen } from '@/lib/canvas/viewport'
import { getSceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore } from '@/lib/store'
import { setupComponentBoard } from '@/tests/componentBoard'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()
const button = (name: string) => screen.getByRole('button', { name })

// 四角1つの部品を置き、案内を出しておく
const setup = async (box = { left: 300, top: 300, width: 100, height: 50 }) => {
  board.shape('box', box)
  const definition = await board.create('box')
  store().renameComponent(definition.id, '保存する')
  render(<ComponentEditBanner />)
}

// 編集を始めるボタンを、マウスかキーで押したことにする
const start = async (options: { isByKeyboard?: boolean; isNewVariant?: boolean } = {}) => {
  const opener = document.body.appendChild(document.createElement('button'))
  opener.focus()
  const { matches } = Element.prototype
  // jsdom は :focus-visible を見分けられない
  const spy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector
  ) {
    return selector === ':focus-visible' ? !!options.isByKeyboard : matches.call(this, selector)
  })
  await act(() => store().startComponentEdit(undefined, options))
  spy.mockRestore()
  opener.remove()
}

afterEach(() => {
  cleanup()
  useCanvasStore.setState({ isComponentEditBusy: false })
})

describe('編集の帯', () => {
  it('どの部品の、どのバリアントを編集しているかを、名前を囲んで示す', async () => {
    await setup()
    await start()
    expect(screen.getByRole('status')).toHaveTextContent('「保存する」を編集中')
    await act(() => store().cancelComponentEdit())
    expect(screen.queryByRole('status')).toBeNull()
    await start({ isNewVariant: true })
    expect(screen.getByRole('status')).toHaveTextContent('「保存する」の「バリアント 2」を編集中')
  })

  it('キーで始めたときだけ、「完了」へフォーカスを移す', async () => {
    await setup()
    await start({ isByKeyboard: true })
    expect(button('完了')).toHaveFocus()
    await act(() => store().cancelComponentEdit())
    await start()
    expect(button('完了')).not.toHaveFocus()
  })

  it('編集する要素が画面の外にあるときは、見える所まで動かす', async () => {
    await setup({ left: 300, top: -400, width: 100, height: 50 })
    await start()
    const { top } = boxToScreen(board.canvas, getSceneBox(board.canvas.getObjects()[0]))
    expect(top).toBeGreaterThan(0)
  })

  it('見えているときは、動かさない', async () => {
    await setup()
    const before = [...board.canvas.viewportTransform!]
    await start()
    expect(board.canvas.viewportTransform).toEqual(before)
  })

  it('編集中に部品の名前を変えても、見ている所は動かさない', async () => {
    await setup()
    await start()
    board.canvas.relativePan(new fabric.Point(0, -330))
    const before = [...board.canvas.viewportTransform!]
    act(() => store().renameComponent(store().components[0].id, '登録する'))
    expect(screen.getByRole('status')).toHaveTextContent('「登録する」を編集中')
    expect(board.canvas.viewportTransform).toEqual(before)
  })

  it('終える処理の途中は、ボタンを押せない', async () => {
    await setup()
    await start()
    act(() => useCanvasStore.setState({ isComponentEditBusy: true }))
    expect(button('完了')).toBeDisabled()
    expect(button('やめる')).toBeDisabled()
    act(() => useCanvasStore.setState({ isComponentEditBusy: false }))
    await act(async () => {
      button('完了').click()
      await vi.waitFor(() => expect(store().isComponentEditBusy).toBe(false))
    })
    expect(board.instances()).toHaveLength(1)
  })
})

describe('処理の途中で、次の操作をしたとき', () => {
  const ids = () => board.canvas.getObjects().map((o) => o.data?.id)

  it.each([
    ['完了を2回', () => [store().finishComponentEdit(), store().finishComponentEdit()]],
    ['やめるを2回', () => [store().cancelComponentEdit(), store().cancelComponentEdit()]],
    ['完了の後にやめる', () => [store().finishComponentEdit(), store().cancelComponentEdit()]],
  ])('%s: 部品は1つだけ戻る', async (_, press) => {
    await setup()
    const before = ids()
    await start()
    await act(() => Promise.all(press()))
    expect(ids()).toEqual(before)
    expect(store().layers).toHaveLength(1)
    expect(store().isComponentEditBusy).toBe(false)
  })

  it('始めるのを2回: 中身は1回だけ広がる', async () => {
    await setup()
    await act(() => Promise.all([store().startComponentEdit(), store().startComponentEdit()]))
    expect(ids()).toHaveLength(1)
    expect(store().componentEdit).not.toBeNull()
  })

  const CLOSINGS: [string, () => Promise<void>][] = [
    ['完了', () => store().finishComponentEdit()],
    ['やめる', () => store().cancelComponentEdit()],
  ]
  // 編集中に1つ描き足し、取り消せるようにしておく
  const startAndDraw = async () => {
    await setup()
    await start()
    const before = ids()
    act(() => {
      board.shape('added', { left: 300, top: 400, width: 100, height: 50 })
      store().saveHistory()
    })
    return before
  }

  it.each(CLOSINGS)(
    '%sの処理の途中で取り消すと、取り消した所から編集を続ける',
    async (_, close) => {
      const before = await startAndDraw()
      await act(() => Promise.all([close(), board.undo()]))
      expect(ids()).toEqual(before)
      expect(store().layers).toHaveLength(1)
      expect(store().componentEdit).not.toBeNull()
      await act(() => store().finishComponentEdit())
      expect(board.instances()).toHaveLength(1)
      expect(store().layers).toHaveLength(1)
    }
  )

  it.each(CLOSINGS)('%sの処理が、取り消しより先に終わっても、記録は消さない', async (_, close) => {
    const before = await startAndDraw()
    const { canvas } = board
    const load = canvas.loadFromJSON.bind(canvas)
    vi.spyOn(canvas, 'loadFromJSON').mockImplementationOnce((json, done) => {
      setTimeout(() => load(json, done), 50)
      return canvas
    })
    await act(() => Promise.all([board.undo(), close()]))
    expect(ids()).toEqual(before)
    expect(store().componentEdit).not.toBeNull()
    await act(() => board.redo())
    expect(ids()).toEqual([...before, 'added'])
  })

  it.each(CLOSINGS)('%sの処理の途中で、別のタブから届いた部品を消さない', async (_, close) => {
    await setup()
    await start()
    const [part] = store().components
    await act(async () => {
      const closing = close()
      useCanvasStore.setState({ components: [part, { ...part, id: 'other' }] })
      await closing
    })
    expect(store().components.map((c) => c.id)).toEqual([part.id, 'other'])
    expect(board.instances()).toHaveLength(1)
  })

  it('部品にする途中で取り消すと、部品にしない', async () => {
    act(() => {
      board.shape('first', { left: 300, top: 300, width: 100, height: 50 })
      store().saveHistory()
      board.shape('second', { left: 300, top: 400, width: 100, height: 50 })
      store().saveHistory()
      board.select('first', 'second')
    })
    await act(() => Promise.all([store().createComponentFromSelection(), board.undo()]))
    expect(ids()).toEqual(['first'])
    expect(store().layers).toHaveLength(1)
    expect(store().components).toHaveLength(0)
  })

  it('途中で失敗しても、もう一度押せる', async () => {
    await setup()
    await start()
    vi.mocked(fabric.Object.prototype.toDataURL).mockImplementationOnce(() => {
      throw new Error('描けない')
    })
    await act(() => expect(store().finishComponentEdit()).rejects.toThrow('描けない'))
    expect(store().componentEdit).not.toBeNull()
    await act(() => store().finishComponentEdit())
    expect(store().componentEdit).toBeNull()
    expect(board.instances()).toHaveLength(1)
  })
})
