import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { usePageSync } from '@/hooks/canvas/usePageSync'
import { internalsOf } from '@/lib/canvas/internals'
import { centerOn, getViewCenter, isContentOutOfView } from '@/lib/canvas/viewport'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { addDraft, releaseDraft } from '@/lib/editor/drafts'
import { createLayersFor } from '@/lib/editor/layerFactory'
import { selectObjects } from '@/lib/editor/objectGraph'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { rememberView } from '@/lib/editor/viewMemory'
import {
  keepUnsaved,
  loadLibraryRecord,
  loadPagesFromDB,
  onSavedElsewhere,
  savePagesToDB,
} from '@/lib/storage'
import type { Page } from '@/lib/storeHelpers'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  onSavedElsewhere: vi.fn(() => () => undefined),
  keepUnsaved: vi.fn(() => true),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const SAVE_DELAY_MS = 500
const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const createShape = (id: string, left = 0): fabric.Object => {
  const box = { left, top: 0, width: 100, height: 50 }
  const rect = createBoxShape('rectangle', box, STYLE)
  rect.data = { ...rect.data, id }
  return rect
}

// 四角が1つ置かれた、保存済みのページ
const pageWith = (id: string, objectId: string, left = 0): Page => {
  const shape = createShape(objectId, left)
  return {
    id,
    name: id,
    canvasData: JSON.stringify({ version: '5.5.2', objects: [shape.toObject(['data'])] }),
    layers: createLayersFor(shape),
  }
}

const ids = () => canvas.getObjects().map((o) => o.data?.id)
const pageOf = (id: string) => store().pages.find((p) => p.id === id)!
const savedIds = (pageId: string): (string | undefined)[] => {
  const { canvasData } = pageOf(pageId)
  const { objects } = JSON.parse(canvasData ?? '{"objects":[]}') as {
    objects: { data?: { id?: string } }[]
  }
  return objects.map((o) => o.data?.id)
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

// ボードを開き、ページの読み込みが終わるまで待つ
const open = async () => {
  const view = renderHook(() => usePageSync(canvas))
  await wait(0)
  return view
}

setupCanvasContext()
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  useCanvasStore.setState({
    fabricCanvas: canvas,
    pages: [pageWith('page-a', 'a'), pageWith('page-b', 'b')],
    currentPageId: 'page-a',
    loadedPageId: null,
    pagesInitialized: true,
    layers: [],
    components: [],
    componentEdit: null,
    openGroupIds: [],
    history: [],
    historyIndex: -1,
    isUndoRedoAction: false,
    saveStatus: 'saved',
    saveError: null,
    loadNotice: null,
  })
})
afterEach(() => {
  store().clearHistory()
  vi.useRealTimers()
  vi.restoreAllMocks()
  useCanvasStore.setState({ fabricCanvas: null, pagesInitialized: false })
})

describe('変更の保存', () => {
  it('描きかけとして先に載せた図形も、描き終えると保存される', async () => {
    await open()
    const shape = createShape('drawn', 200)
    addDraft(canvas, shape)
    await wait(SAVE_DELAY_MS)
    expect(savedIds('page-a')).toEqual(['a'])

    releaseDraft(shape)
    store().insertObjects([shape])
    await wait(SAVE_DELAY_MS)
    expect(savedIds('page-a')).toEqual(['a', 'drawn'])
    expect(pageOf('page-a').layers.map((l) => l.objectId)).toEqual(['drawn', 'a'])
  })

  it('描いている途中の図形だけでは、保存も履歴の記録もしない', async () => {
    await open()
    const { history } = store()
    addDraft(canvas, createShape('draft', 200))
    await wait(SAVE_DELAY_MS * 2)
    expect(savePagesToDB).not.toHaveBeenCalled()
    expect(store().history).toBe(history)
  })

  it('続けて変更しても、落ち着いてから1回だけ保存する', async () => {
    await open()
    for (const left of [10, 20, 30]) {
      canvas.getObjects()[0].set({ left })
      canvas.fire('object:modified', { target: canvas.getObjects()[0] })
      await wait(100)
    }
    expect(savePagesToDB).not.toHaveBeenCalled()
    await wait(SAVE_DELAY_MS * 2)
    expect(savePagesToDB).toHaveBeenCalledTimes(1)
    expect(pageOf('page-a').canvasData).toContain('"left":30')
  })

  it('要素を消したことも保存される', async () => {
    await open()
    store().removeLayers(store().layers.map((l) => l.id))
    await wait(SAVE_DELAY_MS)
    expect(savedIds('page-a')).toEqual([])
  })

  it('保存を待っている間にブラウザを閉じても、変更は残る', async () => {
    await open()
    canvas.add(createShape('added', 200))
    window.dispatchEvent(new Event('pagehide'))
    expect(savedIds('page-a')).toEqual(['a', 'added'])
    // 控えるのは保存に渡した分だけなので、渡した後に控える
    expect(savePagesToDB).toHaveBeenCalledBefore(vi.mocked(keepUnsaved))
  })

  it.each([
    ['控えられたら、何も聞かずに閉じる', true, false],
    ['控えきれなかったときだけ、閉じてよいかを確かめる', false, true],
  ])('書き終えていない変更を%s', async (_label, isKept, isAsked) => {
    vi.mocked(keepUnsaved).mockReturnValueOnce(isKept)
    await open()
    const leaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leaving)
    expect(leaving.defaultPrevented).toBe(isAsked)
  })

  it('文字を書いている途中にブラウザを閉じても、書いた分は残る', async () => {
    await open()
    const text = new fabric.IText('書きかけ', { data: { id: 'text' } })
    store().insertObjects([text])
    await wait(SAVE_DELAY_MS * 2)
    text.set({ text: '書きかけの文章' })
    canvas.fire('text:changed', { target: text })
    window.dispatchEvent(new Event('pagehide'))
    expect(pageOf('page-a').canvasData).toContain('書きかけの文章')
  })

  it('変更が無ければ、閉じるときに保存しない', async () => {
    await open()
    window.dispatchEvent(new Event('pagehide'))
    expect(savePagesToDB).not.toHaveBeenCalled()
  })

  it('取り消しで戻している途中には保存せず、終わってから保存する', async () => {
    await open()
    useCanvasStore.setState({ isUndoRedoAction: true })
    canvas.add(createShape('added', 200))
    await wait(SAVE_DELAY_MS)
    expect(savedIds('page-a')).toEqual(['a'])
    useCanvasStore.setState({ isUndoRedoAction: false })
    await wait(SAVE_DELAY_MS)
    expect(savedIds('page-a')).toEqual(['a', 'added'])
  })

  it('大きすぎて保存できないときは、前の保存を残したまま、容量が足りないことを知らせる', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await open()
    canvas.toJSON = () => {
      throw new RangeError('Invalid string length')
    }
    canvas.add(createShape('added', 200))
    await wait(SAVE_DELAY_MS)
    expect(store()).toMatchObject({ saveStatus: 'error', saveError: 'full' })
    expect(savedIds('page-a')).toEqual(['a'])
  })
})

describe('ページの読み込み', () => {
  it('ページを開いただけでは、保存しない', async () => {
    await open()
    await wait(SAVE_DELAY_MS * 2)
    expect(ids()).toEqual(['a'])
    expect(savePagesToDB).not.toHaveBeenCalled()
  })

  it('読み込みが終わる前の内容では、保存しない', async () => {
    // 要素を作っている途中で、読み込みを止める
    const { enlivenObjects } = fabric.util
    let finish: () => void = () => undefined
    vi.spyOn(fabric.util, 'enlivenObjects').mockImplementationOnce((...args) => {
      finish = () => enlivenObjects(...args)
    })
    await open()
    canvas.add(createShape('partial'))
    await wait(SAVE_DELAY_MS * 2)
    window.dispatchEvent(new Event('pagehide'))
    expect(savedIds('page-a')).toEqual(['a'])
    finish()
    await wait(SAVE_DELAY_MS * 2)
    expect(ids()).toEqual(['a'])
    expect(savePagesToDB).not.toHaveBeenCalled()
  })

  it('保存データの準備ができる前は、読み込みも保存もしない', async () => {
    useCanvasStore.setState({ pagesInitialized: false })
    await open()
    canvas.add(createShape('early'))
    await wait(SAVE_DELAY_MS)
    expect(savePagesToDB).not.toHaveBeenCalled()
    act(() => useCanvasStore.setState({ pagesInitialized: true }))
    await wait(0)
    expect(ids()).toEqual(['a'])
  })

  it('別のページに切り替えると、保存前の変更も残したまま、次のページの内容になる', async () => {
    await open()
    canvas.add(createShape('added', 200))
    act(() => store().setCurrentPage('page-b'))
    await wait(SAVE_DELAY_MS)
    expect(ids()).toEqual(['b'])
    expect(savedIds('page-a')).toEqual(['a', 'added'])
    expect(savedIds('page-b')).toEqual(['b'])
  })

  it('ページを切り替えただけでは、開いたページを保存し直さない', async () => {
    await open()
    act(() => store().setCurrentPage('page-b'))
    vi.mocked(savePagesToDB).mockClear()
    await wait(SAVE_DELAY_MS * 2)
    expect(ids()).toEqual(['b'])
    expect(savePagesToDB).not.toHaveBeenCalled()
  })

  it('すぐに元のページへ戻っても、別のページの内容で上書きされない', async () => {
    await open()
    act(() => {
      store().setCurrentPage('page-b')
      store().setCurrentPage('page-a')
    })
    await wait(SAVE_DELAY_MS)
    expect(ids()).toEqual(['a'])
    expect(savedIds('page-a')).toEqual(['a'])
    expect(savedIds('page-b')).toEqual(['b'])
  })

  it('次のページの読み込み中にレイヤーを変えても、前のページの内容は書かれない', async () => {
    await open()
    // 要素を作っている途中で、読み込みを止める
    const { enlivenObjects } = fabric.util
    let finish: () => void = () => undefined
    vi.spyOn(fabric.util, 'enlivenObjects').mockImplementationOnce((...args) => {
      finish = () => enlivenObjects(...args)
    })
    const [layerOfA] = store().layers
    act(() => store().setCurrentPage('page-b'))
    await wait(0)
    store().setLayers([layerOfA])
    store().updateLayerName(layerOfA.id, '読み込み中に変えた名前')
    store().toggleLayerExpanded(layerOfA.id)
    expect(pageOf('page-b').layers.map((l) => l.objectId)).toEqual(['b'])
    expect(savedIds('page-b')).toEqual(['b'])
    finish()
    await wait(SAVE_DELAY_MS * 2)
    expect(store().layers.map((l) => l.objectId)).toEqual(['b'])
  })

  it('ページを切り替えると、取り消しで前のページの内容に戻らない', async () => {
    await open()
    store().insertObjects([createShape('added', 200)])
    expect(store().canUndo()).toBe(true)
    act(() => store().setCurrentPage('page-b'))
    await wait(0)
    expect(store().canUndo()).toBe(false)
  })

  describe('壊れているとき', () => {
    const broken = (id: string): Page => ({ ...pageWith(id, id), canvasData: '{broken' })

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })

    it('開けないページは、元のデータを残したまま、ほかのページを開いて知らせる', async () => {
      useCanvasStore.setState({ pages: [broken('page-a'), pageWith('page-b', 'b')] })
      await open()
      await wait(SAVE_DELAY_MS * 2)
      expect(store().currentPageId).toBe('page-b')
      expect(ids()).toEqual(['b'])
      expect(pageOf('page-a').canvasData).toBe('{broken')
      expect(store().loadNotice).toBe('brokenPage')
    })

    it('開けないページに切り替えると、いま開いているページに戻る', async () => {
      useCanvasStore.setState({
        pages: [broken('page-c'), pageWith('page-a', 'a'), pageWith('page-b', 'b')],
        currentPageId: 'page-b',
      })
      await open()
      act(() => store().setCurrentPage('page-c'))
      await wait(0)
      expect(store().currentPageId).toBe('page-b')
      expect(ids()).toEqual(['b'])
    })

    it('開けないページしか無ければ、新しいページを足して使い始められる', async () => {
      useCanvasStore.setState({ pages: [broken('page-a')] })
      await open()
      expect(store().pages).toHaveLength(2)
      expect(store().currentPageId).toBe(store().pages[1].id)
      expect(store().loadedPageId).toBe(store().currentPageId)
    })

    it('壊れた要素が混ざっていたら、残りの要素とレイヤーで開いて知らせる', async () => {
      const page = pageWith('page-a', 'a')
      const { objects } = JSON.parse(page.canvasData!) as { objects: object[] }
      const unknownNode = { type: 'unknown', data: { id: 'x' } }
      const [layer] = page.layers
      useCanvasStore.setState({
        pages: [
          {
            ...page,
            canvasData: JSON.stringify({ objects: [...objects, unknownNode] }),
            layers: [layer, { ...layer, id: 'x', objectId: 'x' }],
          },
        ],
      })
      await open()
      expect(ids()).toEqual(['a'])
      expect(store().layers.map((l) => l.objectId)).toEqual(['a'])
      expect(store().loadNotice).toBe('brokenObjects')
    })
  })
})

describe('別のタブで保存されたとき', () => {
  // どのタブからも読み書きされる、保存先の代わり
  let saved: Page[]

  const notify = async (record: 'pages' | 'library') => {
    const [listener] = vi.mocked(onSavedElsewhere).mock.lastCall as unknown as [
      (record: string) => void,
    ]
    listener(record)
    await wait(0)
  }
  const saveElsewhere = (pages: Page[]) => {
    saved = pages
    return notify('pages')
  }

  beforeEach(() => {
    vi.mocked(loadPagesFromDB).mockImplementation(async () => saved)
    vi.mocked(savePagesToDB).mockImplementation(async (pages) => {
      saved = pages
    })
  })
  afterEach(() => {
    vi.mocked(loadPagesFromDB).mockResolvedValue(null)
    vi.mocked(savePagesToDB).mockResolvedValue(undefined)
  })

  it('開いているページも、保存された内容に変わる', async () => {
    await open()
    await saveElsewhere([pageWith('page-a', 'changed'), pageWith('page-b', 'b')])
    expect(ids()).toEqual(['changed'])
  })

  it('取り込んだだけでは、保存し返さない', async () => {
    await open()
    await saveElsewhere([pageWith('page-a', 'changed'), pageWith('page-b', 'b')])
    await wait(SAVE_DELAY_MS * 2)
    expect(savePagesToDB).not.toHaveBeenCalled()
  })

  it('取り込んだ後の取り消しで、別のタブの変更を巻き戻さない', async () => {
    await open()
    store().insertObjects([createShape('added', 200)])
    await wait(SAVE_DELAY_MS)
    await saveElsewhere([pageWith('page-a', 'changed'), pageWith('page-b', 'b')])
    expect(store().canUndo()).toBe(false)
  })

  it('取り込んでも、見ていた場所と拡大率は変わらない', async () => {
    await open()
    centerOn(canvas, { x: 40, y: 20 }, 150)
    await saveElsewhere([pageWith('page-a', 'changed'), pageWith('page-b', 'b')])
    expect(getViewCenter(canvas)).toEqual({ x: 40, y: 20 })
    expect(store().zoom).toBe(150)
  })

  it('まだ保存していない変更があるページは手元の内容を残し、ほかのページだけ合わせる', async () => {
    await open()
    canvas.add(createShape('added', 200))
    await saveElsewhere([pageWith('page-a', 'changed'), pageWith('page-b', 'renewed')])
    await wait(SAVE_DELAY_MS * 2)
    expect(ids()).toEqual(['a', 'added'])
    expect(savedIds('page-a')).toEqual(['a', 'added'])
    expect(savedIds('page-b')).toEqual(['renewed'])
  })

  it('要素を動かしている間は待ち、終わってから取り込む', async () => {
    await open()
    internalsOf(canvas)._currentTransform = { actionPerformed: true } as never
    await saveElsewhere([pageWith('page-a', 'changed'), pageWith('page-b', 'b')])
    await wait(SAVE_DELAY_MS * 3)
    expect(ids()).toEqual(['a'])
    internalsOf(canvas)._currentTransform = null as never
    await wait(SAVE_DELAY_MS)
    expect(ids()).toEqual(['changed'])
  })

  it('保存に失敗している間は、手元の内容を残す', async () => {
    await open()
    useCanvasStore.setState({ saveError: 'full' })
    await saveElsewhere([pageWith('page-a', 'changed')])
    expect(ids()).toEqual(['a'])
    expect(store().pages).toHaveLength(2)
  })

  it('開いているページが消されていたら、残っている先頭のページを開く', async () => {
    await open()
    await saveElsewhere([pageWith('page-b', 'b')])
    expect(store().currentPageId).toBe('page-b')
    expect(ids()).toEqual(['b'])
  })

  it('部品が変わったら、置いてある部品にも反映する', async () => {
    vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
    await open()
    const [shape] = canvas.getObjects()
    shape.set({ fill: '#ff0000' })
    selectObjects(canvas, [shape])
    await store().createComponentFromSelection()
    await wait(SAVE_DELAY_MS * 2)
    const [component] = store().components
    const repainted = JSON.stringify(component).replaceAll('#ff0000', '#00ff00')
    const changed = { ...(JSON.parse(repainted) as ComponentDefinition), version: 2 }
    vi.mocked(loadLibraryRecord).mockResolvedValueOnce([changed])
    await notify('library')
    const [instance] = canvas.getObjects() as fabric.Group[]
    expect(instance.getObjects()[0].fill).toBe('#00ff00')
  })
})

describe('開いたときに見える場所', () => {
  it('前に見ていた場所に戻る', async () => {
    centerOn(canvas, { x: 60, y: 30 }, 200)
    rememberView(canvas, 'page-a', ['page-a', 'page-b'])
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    await open()
    expect(getViewCenter(canvas)).toEqual({ x: 60, y: 30 })
    expect(store().zoom).toBe(200)
  })

  it('前に見ていた場所に何も無くなっていたら、置いたものが見えるようにする', async () => {
    centerOn(canvas, { x: 9000, y: 9000 }, 100)
    rememberView(canvas, 'page-a', ['page-a', 'page-b'])
    await open()
    expect(isContentOutOfView(canvas)).toBe(false)
  })

  it('ページを行き来しても、それぞれの見ていた場所に戻る', async () => {
    await open()
    centerOn(canvas, { x: 40, y: 20 }, 100)
    act(() => store().setCurrentPage('page-b'))
    await wait(0)
    act(() => store().setCurrentPage('page-a'))
    await wait(0)
    expect(getViewCenter(canvas)).toEqual({ x: 40, y: 20 })
  })
})
