import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { usePageSync } from '@/hooks/canvas/usePageSync'
import { internalsOf } from '@/lib/canvas/internals'
import { centerOn, getViewCenter, isContentOutOfView } from '@/lib/canvas/viewport'
import { COMPONENT_EDIT_STORAGE_KEY } from '@/lib/components/componentConstants'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { applyProperty } from '@/lib/editor/applyProperty'
import { getBoardTone } from '@/lib/editor/boardTone'
import { addDraft, releaseDraft } from '@/lib/editor/drafts'
import { createLayersFor } from '@/lib/editor/layerFactory'
import { selectObjects } from '@/lib/editor/objectGraph'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { getLastPageId, rememberView } from '@/lib/editor/viewMemory'
import {
  keepUnsaved,
  loadLibraryRecord,
  loadPagesFromDB,
  onSavedElsewhere,
  savePagesToDB,
} from '@/lib/storage'
import type { Page } from '@/lib/storeHelpers'
import { useCanvasStore } from '@/lib/store'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor, stopTextEditing } from '@/lib/text/writing'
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
const objectOf = (id: string) => canvas.getObjects().find((o) => o.data?.id === id)!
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
    saveErrors: {},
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
    expect(store().saveErrors).toEqual({ pages: 'full' })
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

  it('読み込む前に描いたものへ、取り消しで戻らない', async () => {
    useCanvasStore.setState({ pagesInitialized: false })
    await open()
    store().insertObjects([createShape('early')])
    store().insertObjects([createShape('early-2')])
    act(() => useCanvasStore.setState({ pagesInitialized: true }))
    await wait(0)
    expect(store().canUndo()).toBe(false)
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

  it('取り消しの途中で切り替えても、前のページの内容が次のページに入らない', async () => {
    await open()
    store().insertObjects([createShape('added', 200)])
    // 要素の多いページを戻しているときのように、読み込みに時間がかかる状態にする
    const load = canvas.loadFromJSON.bind(canvas)
    canvas.loadFromJSON = ((json: unknown, callback: () => void) => {
      setTimeout(() => load(json as string, callback), 100)
      return canvas
    }) as typeof canvas.loadFromJSON
    store().undo()
    await wait(0)
    act(() => store().setCurrentPage('page-b'))
    await wait(SAVE_DELAY_MS * 2)
    expect(ids()).toEqual(['b'])
    expect(store().layers.map((l) => l.objectId)).toEqual(['b'])
    expect(savedIds('page-b')).toEqual(['b'])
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
  // 別のタブで、保存されている page-a に描き足す
  const drawElsewhere = (id: string) => {
    const shape = createShape(id, 400)
    return saveElsewhere(
      saved.map((page) => {
        if (page.id !== 'page-a') return page
        const content = JSON.parse(page.canvasData!) as { objects: object[] }
        const objects = [...content.objects, shape.toObject(['data'])]
        return {
          ...page,
          canvasData: JSON.stringify({ ...content, objects }),
          layers: [...createLayersFor(shape), ...page.layers],
        }
      })
    )
  }

  beforeEach(() => {
    saved = store().pages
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

  it('読み直しに失敗しても手元の内容で続け、読めるようになったら取り込む', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await open()
    vi.mocked(loadPagesFromDB).mockRejectedValueOnce(new Error('lost'))
    await drawElsewhere('elsewhere')
    expect(ids()).toEqual(['a'])
    await wait(SAVE_DELAY_MS)
    expect(ids()).toEqual(['a', 'elsewhere'])
  })

  describe('文字を書きかけのとき', () => {
    const type = (text: string) => {
      const editor = getActiveEditor(canvas)!
      editor.set({ text })
      editor.setSelectionStart(text.length)
      editor.setSelectionEnd(text.length)
      editor.fire('changed')
      canvas.fire('text:changed', { target: editor })
    }

    it('書いた分が保存できていれば、すぐに取り込み、同じ所から書き続けられる', async () => {
      await open()
      startTextEditing(canvas, objectOf('a'))
      type('書きかけ')
      await wait(SAVE_DELAY_MS)
      await drawElsewhere('elsewhere')
      const editor = getActiveEditor(canvas)!
      expect(objectOf('elsewhere')).toBeDefined()
      expect(store().layers.map((l) => l.name)).toEqual(['四角 1', '書きかけ'])
      expect(editor.text).toBe('書きかけ')
      expect([editor.selectionStart, editor.selectionEnd]).toEqual([4, 4])

      type('書きかけの続き')
      stopTextEditing(canvas)
      await wait(SAVE_DELAY_MS * 2)
      expect(savedIds('page-a')).toEqual(['a', 'elsewhere'])
      expect(pageOf('page-a').canvasData).toContain('書きかけの続き')
    })

    it('何も打たずに終えても、別のタブで描いたものを消さない', async () => {
      await open()
      startTextEditing(canvas, objectOf('a'))
      await wait(SAVE_DELAY_MS)
      await drawElsewhere('elsewhere')
      stopTextEditing(canvas)
      await wait(SAVE_DELAY_MS * 2)
      expect(ids()).toEqual(['a', 'elsewhere'])
    })

    it('まだ保存していない文字があるときは、手元の内容を残す', async () => {
      await open()
      startTextEditing(canvas, objectOf('a'))
      type('打ったばかり')
      await drawElsewhere('elsewhere')
      stopTextEditing(canvas)
      await wait(SAVE_DELAY_MS * 2)
      expect(savedIds('page-a')).toEqual(['a'])
      expect(pageOf('page-a').canvasData).toContain('打ったばかり')
    })

    it('まだ何も書いていない文字を置いていても、別のタブで描いたものを消さず、そのまま書ける', async () => {
      await open()
      const text = new fabric.Textbox('', { data: { id: 'blank' } })
      store().insertObjects([text], { record: false })
      startTextEditing(canvas, text)
      await wait(SAVE_DELAY_MS * 2)
      vi.mocked(savePagesToDB).mockClear()
      for (const id of ['first', 'second']) {
        await drawElsewhere(id)
        expect(objectOf(id)).toBeDefined()
        expect(getActiveEditor(canvas)?.data?.id).toBe('blank')
      }
      // 保存し返すと、別のタブの取り消しの記録まで消えてしまう
      expect(savePagesToDB).not.toHaveBeenCalled()

      type('後から書いた文')
      stopTextEditing(canvas)
      await wait(SAVE_DELAY_MS * 2)
      expect(savedIds('page-a')).toEqual(['a', 'first', 'second', 'blank'])
      expect(store().layers.map((l) => l.objectId)).toEqual(['blank', 'second', 'first', 'a'])

      // 取り消しても、見えない空の文字が残らない
      store().undo()
      await wait(0)
      expect(ids()).toEqual(['a', 'first', 'second'])
    })

    it('何も書かずに終えた文字は、取り込んだ後でも残らない', async () => {
      await open()
      const text = new fabric.Textbox('', { data: { id: 'blank' } })
      store().insertObjects([text], { record: false })
      startTextEditing(canvas, text)
      // ボードでは useInlineText が行う片付け
      text.on('editing:exited', () => store().removeLayers([store().layers[0].id]))
      await wait(SAVE_DELAY_MS * 2)
      await drawElsewhere('elsewhere')
      expect(savedIds('page-a')).toContain('elsewhere')
      stopTextEditing(canvas)
      await wait(SAVE_DELAY_MS * 2)
      expect(savedIds('page-a')).toEqual(['a', 'elsewhere'])
    })

    it('グループの中に置いた空の文字は、二重にならない', async () => {
      await open()
      store().insertObjects([createShape('b', 200)])
      selectObjects(canvas, [objectOf('a'), objectOf('b')])
      store().groupSelection()
      const [group] = canvas.getObjects()
      store().enterGroup(group)
      const text = new fabric.Textbox('', { data: { id: 'blank' } })
      store().insertObjects([text], { record: false })
      startTextEditing(canvas, text)
      await wait(SAVE_DELAY_MS * 2)
      await drawElsewhere('elsewhere')
      expect(getActiveEditor(canvas)?.data?.id).toBe('blank')
      type('中の文字')
      stopTextEditing(canvas)
      store().exitAllGroups()
      await wait(SAVE_DELAY_MS * 2)
      expect(savedIds('page-a')).toEqual([group.data?.id, 'elsewhere'])
      expect(pageOf('page-a').layers.filter((l) => l.objectId === 'blank')).toHaveLength(1)
      const { objects } = JSON.parse(pageOf('page-a').canvasData!) as {
        objects: { objects?: object[] }[]
      }
      expect(objects[0].objects).toHaveLength(3)
    })

    it('グループの中の文字でも、グループを開き直して書き続けられる', async () => {
      await open()
      store().insertObjects([createShape('b', 200)])
      selectObjects(canvas, [objectOf('a'), objectOf('b')])
      store().groupSelection()
      const [group] = canvas.getObjects()
      store().enterGroup(group)
      startTextEditing(canvas, objectOf('b'))
      type('中の文字')
      await wait(SAVE_DELAY_MS * 2)
      await drawElsewhere('elsewhere')
      expect(store().openGroupIds).toEqual([group.data?.id])
      expect(getActiveEditor(canvas)?.text).toBe('中の文字')
      stopTextEditing(canvas)
      store().exitAllGroups()
      await wait(SAVE_DELAY_MS * 2)
      expect(savedIds('page-a')).toEqual([group.data?.id, 'elsewhere'])
    })

    it('置いた部品の中の文字でも、書き続けられる', async () => {
      vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
      await open()
      selectObjects(canvas, [objectOf('a')])
      await store().createComponentFromSelection()
      const instance = canvas.getObjects()[0] as fabric.Group
      startTextEditing(canvas, instance.getObjects()[0], { instance })
      type('置いた先の文字')
      await wait(SAVE_DELAY_MS * 2)
      await drawElsewhere('elsewhere')
      expect(getActiveEditor(canvas)?.text).toBe('置いた先の文字')
      type('置いた先の文字の続き')
      stopTextEditing(canvas)
      await wait(SAVE_DELAY_MS * 2)
      expect(pageOf('page-a').canvasData).toContain('置いた先の文字の続き')
    })

    it('書いていた要素が別のタブで消されていたら、書くのを終える', async () => {
      await open()
      startTextEditing(canvas, objectOf('a'))
      await saveElsewhere([pageWith('page-a', 'changed'), pageWith('page-b', 'b')])
      expect(getActiveEditor(canvas)).toBeNull()
      expect(ids()).toEqual(['changed'])
    })
  })

  describe('部品の編集中のとき', () => {
    beforeEach(() => {
      vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
    })

    // 四角を部品にして、その中身の編集を始め、保存されるまで待つ
    const startEditing = async () => {
      await open()
      selectObjects(canvas, [objectOf('a')])
      await store().createComponentFromSelection()
      const instanceId = canvas.getObjects()[0].data!.id!
      await store().startComponentEdit()
      await wait(SAVE_DELAY_MS * 2)
      return instanceId
    }

    it('取り込んだ後も編集を続けられ、やめても、別のタブで描いたものは残る', async () => {
      const instanceId = await startEditing()
      await drawElsewhere('elsewhere')
      expect(store().componentEdit?.baselineIds).toEqual(['elsewhere'])
      await store().cancelComponentEdit()
      expect(ids()).toEqual([instanceId, 'elsewhere'])
      expect(store().componentEdit).toBeNull()
    })

    it('完了しても、別のタブで描いたものは部品の中に入らない', async () => {
      const instanceId = await startEditing()
      await drawElsewhere('elsewhere')
      await store().finishComponentEdit()
      expect(ids()).toEqual([instanceId, 'elsewhere'])
      expect(store().components[0].node.data?.id).not.toBe('elsewhere')
    })

    it('別のタブで始まった編集は、このタブでは始めない', async () => {
      await open()
      selectObjects(canvas, [objectOf('a')])
      await store().createComponentFromSelection()
      await wait(SAVE_DELAY_MS * 2)
      const before = saved
      await store().startComponentEdit()
      await wait(SAVE_DELAY_MS * 2)
      const editing = saved
      const editedIds = ids()
      const { componentEdit } = store()
      // 編集を始める前のタブに戻し、控えだけが残っている状態にする
      useCanvasStore.setState({ componentEdit: null })
      await saveElsewhere(before)
      localStorage.setItem(COMPONENT_EDIT_STORAGE_KEY, JSON.stringify(componentEdit))
      await saveElsewhere(editing)
      expect(ids()).toEqual(editedIds)
      expect(store().componentEdit).toBeNull()
      // 編集しているタブが開き直したときのために、控えは消さない
      expect(localStorage.getItem(COMPONENT_EDIT_STORAGE_KEY)).not.toBeNull()
    })

    it('一覧から始めた編集が別のタブで終わっていたら、こちらも終える', async () => {
      await open()
      selectObjects(canvas, [objectOf('a')])
      await store().createComponentFromSelection()
      await wait(SAVE_DELAY_MS * 2)
      const before = saved
      canvas.discardActiveObject()
      await store().startComponentEdit(store().components[0].id)
      await wait(SAVE_DELAY_MS * 2)
      expect(store().componentEdit?.isTemporary).toBe(true)
      await saveElsewhere(before)
      expect(store().componentEdit).toBeNull()
    })

    it('別のタブで編集が終わっていたら、こちらも終える', async () => {
      const instanceId = await startEditing()
      const placed = pageWith('page-a', instanceId)
      await saveElsewhere([placed, pageWith('page-b', 'b')])
      expect(store().componentEdit).toBeNull()
      expect(ids()).toEqual([instanceId])
    })
  })

  it('保存に失敗している間は、手元の内容を残す', async () => {
    await open()
    useCanvasStore.setState({ saveErrors: { pages: 'full' } })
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

  it('消されたページと残っているページがどちらも空でも、描いたものは残っているページに保存される', async () => {
    const empty = (id: string): Page => ({ id, name: id, canvasData: null, layers: [] })
    useCanvasStore.setState({ pages: [empty('page-a'), empty('page-b')] })
    await open()
    await saveElsewhere([empty('page-b')])
    store().insertObjects([createShape('drawn')])
    await wait(SAVE_DELAY_MS * 2)
    expect(savedIds('page-b')).toEqual(['drawn'])
  })

  describe('部品が変わったとき', () => {
    beforeEach(() => {
      vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
    })

    // 赤い四角の部品を置いた状態にする
    const placeComponent = async () => {
      await open()
      applyProperty(objectOf('a'), 'fill', '#ff0000', getBoardTone(store()))
      selectObjects(canvas, [objectOf('a')])
      await store().createComponentFromSelection()
      await wait(SAVE_DELAY_MS * 2)
    }
    // 別のタブで、部品を緑に塗り替える
    const repaintElsewhere = async () => {
      const repainted = JSON.stringify(store().components[0]).replaceAll('#ff0000', '#00ff00')
      const changed = { ...(JSON.parse(repainted) as ComponentDefinition), version: 2 }
      vi.mocked(loadLibraryRecord).mockResolvedValueOnce([changed])
      await notify('library')
    }
    const instanceFill = () => {
      const instance = canvas.getObjects().find((o) => o.data?.type === 'instance') as fabric.Group
      return instance.getObjects()[0].fill
    }
    const undo = async () => {
      store().undo()
      await wait(0)
    }

    it('置いてある部品にも反映する', async () => {
      await placeComponent()
      await repaintElsewhere()
      expect(instanceFill()).toBe('#00ff00')
    })

    it('反映しただけでは、保存し返さず、取り消しの回数も変えない', async () => {
      await placeComponent()
      store().insertObjects([createShape('memo', 300)])
      await wait(SAVE_DELAY_MS * 2)
      vi.mocked(savePagesToDB).mockClear()
      await repaintElsewhere()
      await wait(SAVE_DELAY_MS * 2)
      expect(savePagesToDB).not.toHaveBeenCalled()

      await undo()
      expect(objectOf('memo')).toBeUndefined()
      expect(instanceFill()).toBe('#00ff00')
      expect(store().canUndo()).toBe(false)
    })

    it('文字を書いている途中なら、書き終えてから反映し、取り消しでは文字だけが戻る', async () => {
      await placeComponent()
      store().insertObjects([createShape('memo', 300)])
      await wait(SAVE_DELAY_MS * 2)
      startTextEditing(canvas, objectOf('memo'))
      const editor = getActiveEditor(canvas)!
      editor.set({ text: '書いた文' })
      editor.fire('changed')
      await repaintElsewhere()
      await wait(SAVE_DELAY_MS * 2)
      expect(instanceFill()).toBe('#ff0000')

      stopTextEditing(canvas)
      await wait(SAVE_DELAY_MS * 4)
      expect(instanceFill()).toBe('#00ff00')

      await undo()
      expect(objectOf('memo').data?.label).toBeUndefined()
      expect(instanceFill()).toBe('#00ff00')
      expect(store().components[0].version).toBe(2)
    })
  })
})

describe('中身の版', () => {
  // クラウドとの同期で、利用者が変えたページだけを見分けるための印
  const revOf = (id = 'page-a') => pageOf(id).rev
  const settle = () => wait(SAVE_DELAY_MS * 2)

  it('描く・消す・取り消すたびに変わる', async () => {
    await open()
    store().insertObjects([createShape('added', 200)])
    await settle()
    const first = revOf()
    expect(first).toBeTruthy()
    store().undo()
    await settle()
    const second = revOf()
    expect(second).not.toBe(first)
    canvas.remove(objectOf('a'))
    await settle()
    expect(revOf()).not.toBe(second)
    expect(revOf('page-b')).toBeUndefined()
  })

  it('要素を動かしたり、レイヤーの名前を変えたりしても変わる', async () => {
    await open()
    objectOf('a').set({ left: 300 })
    canvas.fire('object:modified', { target: objectOf('a') })
    await settle()
    const moved = revOf()
    expect(moved).toBeTruthy()
    store().setLayers(store().layers.map((layer) => ({ ...layer, name: '名前' })))
    await settle()
    expect(revOf()).not.toBe(moved)
  })

  it('開いただけ、明暗に合わせて色を決め直しただけ、一覧を開閉しただけでは変わらない', async () => {
    await open()
    store().setLayers(store().layers.map((layer) => ({ ...layer, expanded: true })))
    objectOf('a').set({ stroke: '#ffffff' })
    store().amendHistory()
    await settle()
    expect(revOf()).toBeUndefined()
  })

  it('別のタブの分を取り込んだだけでは変わらない', async () => {
    await open()
    vi.mocked(loadPagesFromDB).mockResolvedValue([
      { ...pageWith('page-a', 'changed'), rev: 'theirs' },
    ])
    const [listener] = vi.mocked(onSavedElsewhere).mock.lastCall!
    listener('pages')
    await settle()
    expect(ids()).toEqual(['changed'])
    expect(revOf()).toBe('theirs')
    vi.mocked(loadPagesFromDB).mockResolvedValue(null)
  })

  it('変えてすぐにページを切り替えても、変えた方のページに付く', async () => {
    await open()
    store().insertObjects([createShape('added', 200)])
    act(() => store().setCurrentPage('page-b'))
    await settle()
    expect(revOf('page-a')).toBeTruthy()
    expect(revOf('page-b')).toBeUndefined()
  })
})

describe('クラウドとの同期で入れ替えるとき', () => {
  const access = () => store().boardAccess!
  const boardWith = (pages: Page[]) => ({ ...access().read()!, pages })
  const replace = (pages: Page[], copies = new Map<string, string>()) =>
    act(async () => {
      const task = access().replace(boardWith(pages), copies)
      await vi.advanceTimersByTimeAsync(0)
      await task
    })

  it('開いているページも入れ替わり、保存されるが、変えたことにはならない', async () => {
    await open()
    await replace([
      { ...pageWith('page-a', 'changed'), rev: 'theirs' },
      { ...pageWith('page-c', 'c'), rev: 'c' },
    ])
    await wait(SAVE_DELAY_MS * 2)
    expect(ids()).toEqual(['changed'])
    expect(vi.mocked(savePagesToDB).mock.lastCall?.[0].map((p) => p.id)).toEqual([
      'page-a',
      'page-c',
    ])
    expect(pageOf('page-a').rev).toBe('theirs')
    expect(store().canUndo()).toBe(false)
  })

  it('開いているページが変わらなければ、取り消しも選択もそのまま続く', async () => {
    await open()
    store().insertObjects([createShape('added', 200)])
    await wait(SAVE_DELAY_MS * 2)
    selectObjects(canvas, [objectOf('added')])
    await replace([pageOf('page-a'), pageWith('page-b', 'renewed')])
    expect(canvas.getActiveObject()).toBe(objectOf('added'))
    expect(store().canUndo()).toBe(true)
    expect(savedIds('page-b')).toEqual(['renewed'])
  })

  it('別のページに分けたら、手元で描いた方を、同じ場所を見たまま開く', async () => {
    await open()
    centerOn(canvas, { x: 40, y: 20 }, 150)
    const mine = pageOf('page-a')
    await replace(
      [pageWith('page-a', 'theirs'), { ...mine, id: 'copy', name: 'page-a (2)' }],
      new Map([['page-a', 'copy']])
    )
    expect(store().currentPageId).toBe('copy')
    expect(ids()).toEqual(['a'])
    expect(getViewCenter(canvas)).toEqual({ x: 40, y: 20 })
    expect(store().zoom).toBe(150)
  })

  it('保存を待っているとき、動かしているとき、部品の編集中は渡さない', async () => {
    await open()
    expect(access().read()).not.toBeNull()
    canvas.add(createShape('added', 200))
    expect(access().read()).toBeNull()
    await wait(SAVE_DELAY_MS * 2)
    expect(access().read()).not.toBeNull()
    internalsOf(canvas)._currentTransform = { actionPerformed: true } as never
    expect(access().read()).toBeNull()
    internalsOf(canvas)._currentTransform = null as never
    useCanvasStore.setState({ componentEdit: {} as never })
    expect(access().read()).toBeNull()
  })

  it('別のタブの分を取り込み終えるまでは渡さない', async () => {
    await open()
    let finish = (_pages: Page[]) => {}
    vi.mocked(loadPagesFromDB).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    const [listener] = vi.mocked(onSavedElsewhere).mock.lastCall!
    listener('pages')
    await wait(0)
    expect(access().read()).toBeNull()
    finish(store().pages)
    await wait(0)
    expect(access().read()).not.toBeNull()
  })

  it('保存できなければ、そろったことにしない', async () => {
    await open()
    vi.mocked(savePagesToDB).mockRejectedValueOnce(new Error('full'))
    const task = access().replace(boardWith([pageWith('page-a', 'changed')]), new Map())
    const failed = expect(task).rejects.toMatchObject({ kind: 'unsaved' })
    await wait(0)
    await failed
  })

  it('保存できなくても、入れ替えた部品は、置いてあるものにも反映する', async () => {
    await open()
    const { syncCanvasInstances } = store()
    const sync = vi.fn().mockResolvedValue(undefined)
    useCanvasStore.setState({ syncCanvasInstances: sync })
    vi.mocked(savePagesToDB).mockRejectedValueOnce(new Error('full'))
    const components = [{ id: 'c1', name: '部品', version: 2 } as ComponentDefinition]
    const task = access().replace({ ...access().read()!, components }, new Map())
    const failed = expect(task).rejects.toMatchObject({ kind: 'unsaved' })
    await wait(SAVE_DELAY_MS * 2)
    await failed
    expect(sync).toHaveBeenCalled()
    useCanvasStore.setState({ syncCanvasInstances })
  })

  it('開き直している間にすべて消したら、消した内容は戻らない', async () => {
    useCanvasStore.setState({ pages: [pageWith('page-1', 'mine')], currentPageId: 'page-1' })
    await open()
    const task = access().replace(boardWith([pageWith('page-1', 'theirs')]), new Map())
    store().resetAll()
    await wait(0)
    await task
    expect(ids()).toEqual([])
    canvas.add(createShape('added'))
    await wait(SAVE_DELAY_MS * 2)
    expect(savedIds('page-1')).toEqual(['added'])
  })

  it('ボードを閉じたら、渡さない', async () => {
    const view = await open()
    view.unmount()
    expect(store().boardAccess).toBeNull()
  })
})

describe('部品の編集の途中で開き直したとき', () => {
  it('編集している部品の抜けた所を、周りの並んだ要素が詰めない', async () => {
    vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
    const view = await open()
    store().insertObjects([createShape('b', 150), createShape('c', 300)], { select: false })
    const frame = createBoxShape('frame', { left: -20, top: -20, width: 500, height: 200 }, STYLE)
    frame.data = { ...frame.data, id: 'frame' }
    store().addFrame(frame)
    selectObjects(canvas, [frame])
    store().setFrameLayout({ direction: 'row', gap: 50, padding: 20, align: 'center' })
    selectObjects(canvas, [objectOf('a')])
    await store().createComponentFromSelection()
    await store().startComponentEdit()
    const { left } = objectOf('c')
    await wait(SAVE_DELAY_MS * 2)

    view.unmount()
    canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
    useCanvasStore.setState({ fabricCanvas: canvas, componentEdit: null, loadedPageId: null })
    await open()
    expect(store().componentEdit).not.toBeNull()
    expect(objectOf('c').left).toBeCloseTo(left!)
  })
})

describe('開いたときに見える場所', () => {
  it('閉じるときの処理ができずに終わっても、次は、最後に開いたページが開く', async () => {
    await open()
    store().setCurrentPage('page-b')
    await wait(0)
    expect(getLastPageId()).toBe('page-b')
  })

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
