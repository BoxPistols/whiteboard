import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import type { ComponentEditSession } from '../components/componentTypes'
import { rememberView } from '../editor/viewMemory'
import { loadPagesFromDB, savePagesToDB } from '../storage'
import type { Page } from '../storeHelpers'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const names = () => store().pages.map((p) => p.name)
const lastSaved = () => vi.mocked(savePagesToDB).mock.lastCall?.[0] as Page[]

const page = (id: string, name = id): Page => ({ id, name, canvasData: null, layers: [] })

const HISTORY_ENTRY = {
  board: { objects: [], settings: '{}', imageKeys: [], size: 2, addedSize: 2 },
  layers: [],
  components: [],
  tokensData: store().tokensData,
  componentEdit: null,
  selectedIds: [],
}

setupCanvasContext()
beforeEach(() => {
  vi.mocked(savePagesToDB).mockClear()
  useCanvasStore.setState({
    fabricCanvas: null,
    pages: [page('page-1', 'ページ 1')],
    currentPageId: 'page-1',
    loadedPageId: null,
    layers: [],
    history: [],
    historyIndex: -1,
    componentEdit: null,
    pagesInitStarted: false,
    pagesInitialized: false,
  })
})
afterEach(() => useCanvasStore.setState({ componentEdit: null }))

describe('ページを追加する', () => {
  it('名前を省くと次の番号の名前が付き、追加したページのIDが返る', () => {
    const id = store().addPage()
    expect(names()).toEqual(['ページ 1', 'ページ 2'])
    expect(store().pages[1].id).toBe(id)
  })

  it('追加しただけでは、開いているページは変わらない', () => {
    store().addPage()
    expect(store().currentPageId).toBe('page-1')
  })
})

describe('ページの名前を変える', () => {
  it('前後の空白を除いた名前になり、保存される', () => {
    store().renamePage('page-1', '  下書き  ')
    expect(names()).toEqual(['下書き'])
    expect(lastSaved()[0].name).toBe('下書き')
  })

  it('空の名前にしようとしても、元の名前のまま', () => {
    store().renamePage('page-1', '   ')
    expect(names()).toEqual(['ページ 1'])
  })
})

describe('ページを消す', () => {
  beforeEach(() => {
    useCanvasStore.setState({
      pages: ['a', 'b', 'c'].map((id) => page(id)),
      currentPageId: 'b',
      history: [HISTORY_ENTRY, HISTORY_ENTRY],
      historyIndex: 1,
    })
  })

  it('開いているページを消すと、1つ前のページが開き、取り消しの履歴は空になる', () => {
    store().removePage('b')
    expect(store().currentPageId).toBe('a')
    expect(store().history).toEqual([])
    expect(store().canUndo()).toBe(false)
  })

  it('先頭のページを開いているときに消すと、次のページが開く', () => {
    useCanvasStore.setState({ currentPageId: 'a' })
    store().removePage('a')
    expect(store().currentPageId).toBe('b')
  })

  it('開いていないページを消しても、開いているページの履歴は残る', () => {
    store().removePage('c')
    expect(store().currentPageId).toBe('b')
    expect(store().history).toHaveLength(2)
  })

  it('最後の1ページは消せない', () => {
    useCanvasStore.setState({ pages: [page('a')], currentPageId: 'a' })
    store().removePage('a')
    expect(names()).toEqual(['a'])
  })

  it('部品の編集中は消せない', () => {
    useCanvasStore.setState({ componentEdit: {} as ComponentEditSession })
    store().removePage('b')
    expect(names()).toEqual(['a', 'b', 'c'])
  })
})

describe('すべてのページを消去する', () => {
  it('空の「ページ 1」だけになって保存され、消した内容には戻れない', () => {
    useCanvasStore.setState({
      pages: [page('first'), page('second')],
      currentPageId: 'second',
      history: [HISTORY_ENTRY, HISTORY_ENTRY],
      historyIndex: 1,
    })
    store().resetAll()
    expect(names()).toEqual(['ページ 1'])
    expect(store().currentPageId).toBe(store().pages[0].id)
    expect(lastSaved()).toEqual(store().pages)
    expect(store().canUndo()).toBe(false)
  })
})

describe('開いたときに表示するページ', () => {
  const canvas = new fabric.Canvas(null, { width: 800, height: 600 })
  const saved = [page('first'), page('second')]

  it('最後に開いていたページを開く', async () => {
    vi.mocked(loadPagesFromDB).mockResolvedValueOnce(saved)
    rememberView(canvas, 'second', ['first', 'second'])
    await store().initializePages()
    expect(store().currentPageId).toBe('second')
    expect(store().pagesInitialized).toBe(true)
  })

  it('最後に開いていたページが無くなっていれば、先頭のページを開く', async () => {
    vi.mocked(loadPagesFromDB).mockResolvedValueOnce(saved)
    rememberView(canvas, 'removed', ['removed'])
    await store().initializePages()
    expect(store().currentPageId).toBe('first')
  })

  it('最初のページを消した後に開き直しても、残っている先頭のページが開く', async () => {
    vi.mocked(loadPagesFromDB).mockResolvedValueOnce([page('second')])
    await store().initializePages()
    expect(store().currentPageId).toBe('second')
  })

  it('保存したページが無ければ、空の「ページ 1」から始まる', async () => {
    await store().initializePages()
    expect(names()).toEqual(['ページ 1'])
    expect(store().pagesInitialized).toBe(true)
  })

  it('読み込みに失敗しても、空のページで使い始められる', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(loadPagesFromDB).mockRejectedValueOnce(new Error('blocked'))
    await store().initializePages()
    expect(store().pagesInitialized).toBe(true)
    error.mockRestore()
  })

  it('続けて呼ばれても、読み込みは1回だけ', async () => {
    vi.mocked(loadPagesFromDB).mockClear()
    await Promise.all([store().initializePages(), store().initializePages()])
    expect(loadPagesFromDB).toHaveBeenCalledTimes(1)
  })
})
