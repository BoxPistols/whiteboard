import type { StateCreator } from 'zustand'
import type { Layer } from '@/types'
import type { CanvasStore } from '../store'
import {
  savePagesToDB,
  loadPagesFromDB,
  onSaveStatusChange,
  type SaveError,
  type SaveStatus,
} from '../storage'
import type { Page } from '../storeHelpers'
import { stringifyCanvas } from '../canvas/serialize'
import {
  DEFAULT_PAGE_ID,
  createDefaultPages,
  createPageId,
  nextPageName,
  uniquePageName,
} from '../editor/pageList'
import { getLastPageId } from '../editor/viewMemory'

// ページを読み込んでいる間の loadedPageId。どのページとも一致せず、途中の内容が保存されない
export const LOADING_PAGE_ID = 'loading'

// 読み込みのときに知らせること。壊れた要素を除いた・開けないページがあった・対応していないファイル
export type LoadNotice = 'brokenObjects' | 'brokenPage' | 'unsupportedFile'

// ファイルから読み込む1ページ分の内容
export interface PageContent {
  name?: string
  notes?: string
  canvas: object | null
  layers?: Layer[]
}

// ページ管理（複数ページ + 永続化 + 初期化）のスライス。store.ts(モノリス)からの段階的分割。
// canvasData は IndexedDB（lib/storage.ts）へ非同期保存。fabricCanvas/layers/history は
// get()/set() 経由で参照する。
export interface PagesSlice {
  pages: Page[]
  currentPageId: string
  // canvas が実際にロード済みのページID。setCurrentPage の保存ガードに使う
  // （currentPageId は切替で即変わるが canvas 内容は非同期ロード完了まで旧ページのまま）
  loadedPageId: string | null
  // ページ初期化完了フラグ（IndexedDB読み込み完了まで自動保存を抑制）
  pagesInitialized: boolean
  // 初期化処理が開始済みか（同期ガード）。pagesInitialized は await 後にしか true に
  // ならず StrictMode の二重実行を弾けないため、開始時点で即立てる同期フラグを別に持つ
  pagesInitStarted: boolean
  saveStatus: SaveStatus
  // 直っていない失敗。次に保存できるまで残る
  saveError: SaveError | null
  // 閉じるまで残る
  loadNotice: LoadNotice | null
  setLoadNotice: (notice: LoadNotice | null) => void
  // 追加したページの id を返す（名前を省くと「ページ 2」のように付ける）
  addPage: (name?: string) => string
  renamePage: (id: string, name: string) => void
  removePage: (id: string) => void
  setCurrentPage: (id: string) => void
  setLoadedPageId: (id: string | null) => void
  updatePageNotes: (id: string, notes: string) => void
  updatePageData: (id: string, canvasData: string, layers: Layer[]) => void
  // 読み込んだページを後ろに加えて、その最初のページを開く
  importPages: (contents: PageContent[]) => void
  initializePages: () => Promise<void>
}

export const createPagesSlice: StateCreator<CanvasStore, [], [], PagesSlice> = (set, get) => {
  // ページの一覧を更新し、裏で保存する
  const commit = (pages: Page[], patch: Partial<CanvasStore> = {}) => {
    set({ pages, ...patch })
    savePagesToDB(pages).catch((error) => {
      console.error('Failed to save pages:', error)
    })
  }
  const updatePage = (id: string, patch: Partial<Page>) =>
    commit(get().pages.map((page) => (page.id === id ? { ...page, ...patch } : page)))

  return {
    pages: createDefaultPages(),
    currentPageId: DEFAULT_PAGE_ID,
    loadedPageId: null,
    pagesInitialized: false,
    pagesInitStarted: false,
    saveStatus: 'saved' as SaveStatus,
    saveError: null,
    loadNotice: null,
    setLoadNotice: (loadNotice) => set({ loadNotice }),
    addPage: (name) => {
      const { pages } = get()
      const id = createPageId()
      commit([...pages, { id, name: name ?? nextPageName(pages), canvasData: null, layers: [] }])
      return id
    },
    renamePage: (id, name) => {
      const trimmed = name.trim()
      if (trimmed) updatePage(id, { name: trimmed })
    },
    removePage: (id) => {
      const { pages, currentPageId, componentEdit, commitEdits, clearHistory } = get()
      const rest = pages.filter((page) => page.id !== id)
      if (componentEdit || rest.length === 0) return
      if (currentPageId !== id) {
        commit(rest)
        return
      }
      // 書きかけの文字や、消したページの内容が、隣のページに現れないようにする
      commitEdits()
      clearHistory()
      const previous = pages.findIndex((page) => page.id === id) - 1
      commit(rest, { currentPageId: rest[Math.max(0, previous)].id })
    },
    setCurrentPage: (id) => {
      // 部品の編集中は、展開した中身が別のページへ取り残されるため切り替えない
      if (id === get().currentPageId || get().componentEdit) return
      get().commitEdits()

      // 切り替え前に現在のページデータを即座に保存（デバウンス中の変更を失わないため）。
      // ただし canvas が現在ページの内容を保持しているとき（loadedPageId === currentPageId）
      // のみ保存する。高速切替(A→B→A)中は canvas がまだ旧ページを表示しているため、
      // 無条件に保存すると別ページの内容で誤上書きしデータが壊れる。
      const { fabricCanvas, currentPageId, layers, loadedPageId } = get()
      if (fabricCanvas && loadedPageId === currentPageId) {
        get().updatePageData(currentPageId, stringifyCanvas(fabricCanvas), layers)
      }

      // ページ切り替え時は履歴をクリア
      get().clearHistory()
      set({ currentPageId: id })
    },
    setLoadedPageId: (id) => set({ loadedPageId: id }),
    updatePageNotes: (id, notes) => updatePage(id, { notes }),
    updatePageData: (id, canvasData, layers) => updatePage(id, { canvasData, layers }),
    importPages: (contents) => {
      const { pages, layers: currentLayers, componentEdit, setCurrentPage } = get()
      if (componentEdit || contents.length === 0) return
      // まだ何も置いていないボードなら、空のページを残さない
      const isUntouched = pages.length === 1 && currentLayers.length === 0 && !pages[0].notes
      const kept = isUntouched ? [] : pages
      const added = contents.reduce<Page[]>((made, { name, notes, canvas, layers = [] }) => {
        const existing = [...kept, ...made]
        const page: Page = {
          id: createPageId(),
          name: name ? uniquePageName(existing, name) : nextPageName(existing),
          canvasData: canvas && JSON.stringify(canvas),
          layers,
          ...(notes && { notes }),
        }
        return [...made, page]
      }, [])
      commit([...kept, ...added])
      setCurrentPage(added[0].id)
    },
    initializePages: async () => {
      if (typeof window === 'undefined') return
      // 二重初期化防止（React StrictMode対策）。pagesInitialized は await 完了後に
      // しか true にならず、StrictMode の2回目マウントを同期で弾けない（リスナー多重登録・
      // 二重読込の原因）。開始時点で即立てる同期フラグ pagesInitStarted で確実に弾く。
      if (get().pagesInitStarted) return
      set({ pagesInitStarted: true })

      // 保存状態リスナーを登録（pagesInitStarted ガードにより初回のみ実行される）
      onSaveStatusChange((saveStatus, error) => {
        set(saveStatus === 'saving' ? { saveStatus } : { saveStatus, saveError: error ?? null })
      })

      try {
        const pages = await loadPagesFromDB()
        if (pages) {
          // 最後に開いていたページから続ける
          const lastPageId = getLastPageId()
          const currentPage = pages.find((p) => p.id === lastPageId) ?? pages[0]
          set({
            pages,
            currentPageId: currentPage.id,
            layers: currentPage.layers ?? [],
            pagesInitialized: true,
          })
        } else {
          set({ pagesInitialized: true })
        }
      } catch (error) {
        console.error('Failed to initialize pages from IndexedDB:', error)
        // 初期化失敗でもフラグを立てて自動保存を有効化（デフォルトページで動作継続）
        set({ pagesInitialized: true })
      }
    },
  }
}
