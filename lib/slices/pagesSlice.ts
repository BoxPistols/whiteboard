import type { StateCreator } from 'zustand'
import type { Layer } from '@/types'
import type { CanvasStore } from '../store'
import {
  savePagesToDB,
  loadPagesFromDB,
  onSaveStatusChange,
  saveLibraryRecord,
  type SavedRecord,
  type SaveError,
} from '../storage'
import { createPageRev, type Page } from '../storeHelpers'
import { isCloudActive } from './cloudSlice'
import { trackRemovals } from '../sync/cloudLink'
import { stringifyCanvas } from '../canvas/serialize'
import { COMPONENTS_STORAGE_KEY } from '../components/componentConstants'
import { toWriteError } from '../dom/safeStorage'
import { NOTICE_LABELS } from '../editor/labels'
import { refreshLayer } from '../editor/layerNames'
import {
  DEFAULT_PAGE_ID,
  createDefaultPages,
  createPageId,
  nextPageName,
  reorderPages,
  uniquePageName,
} from '../editor/pageList'
import { getLastPageId } from '../editor/viewMemory'
import { getActiveTarget } from '../text/editingOwner'
import { getActiveEditor } from '../text/writing'

// ページを読み込んでいる間の loadedPageId。どのページとも一致せず、途中の内容が保存されない
export const LOADING_PAGE_ID = 'loading'

// 読み込みのときに知らせること。壊れた要素を除いた・開けないページがあった・対応していないファイル
export type LoadNotice = 'brokenObjects' | 'brokenPage' | 'unsupportedFile'

// 保存できていないものと、その理由
type SaveErrors = Partial<Record<SavedRecord | 'tokens', SaveError | null>>

// 画面に出す理由。いくつもあるときは、ページのものを先に出す
export const getSaveError = ({ pages, library, tokens }: SaveErrors): SaveError | null =>
  pages ?? library ?? tokens ?? null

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
  // 直っていない失敗。次に保存できるまで残る
  saveErrors: SaveErrors
  // 失敗の説明を閉じたか。閉じても、直るまでは小さな印を残す
  isSaveErrorClosed: boolean
  setSaveError: (record: keyof SaveErrors, error: SaveError | null) => void
  setSaveErrorClosed: (isClosed: boolean) => void
  // 開いているページを、利用者が変えたことにする。次に保存するときに、新しい版になる
  markPageEdited: () => void
  // 開いているページの、いまの内容を保存する。内容を書き出せなければ false
  saveCurrentPage: () => boolean
  // 利用者が頼んだ保存。終わるのを待って、結果を知らせる
  saveNow: () => Promise<void>
  // 閉じるまで残る
  loadNotice: LoadNotice | null
  setLoadNotice: (notice: LoadNotice | null) => void
  // 追加したページの id を返す（名前を省くと「ページ 2」のように付ける）
  addPage: (name?: string) => string
  renamePage: (id: string, name: string) => void
  // 一覧の中での順番を、index 番目に変える
  movePage: (id: string, index: number) => void
  removePage: (id: string) => void
  setCurrentPage: (id: string) => void
  setLoadedPageId: (id: string | null) => void
  updatePageNotes: (id: string, notes: string) => void
  updatePageData: (id: string, canvasData: string, layers: Layer[], rev?: string) => void
  // 読み込んだページを後ろに加えて、その最初のページを開く
  importPages: (contents: PageContent[]) => void
  initializePages: () => Promise<void>
}

export const createPagesSlice: StateCreator<CanvasStore, [], [], PagesSlice> = (set, get) => {
  let saving: Promise<void> = Promise.resolve()
  // 前に保存した後で、利用者が中身を変えたページ
  let editedPageId: string | null = null

  // 空きができたら、前に書けなかった部品とトークンも、もう一度保存する
  const retryOthers = async () => {
    const { saveErrors, tokensData, components, restoreTokens } = get()
    if (saveErrors.tokens) restoreTokens(tokensData)
    if (saveErrors.library) await saveLibraryRecord(COMPONENTS_STORAGE_KEY, components)
  }
  // ページの一覧を更新し、裏で保存する
  const commit = (pages: Page[], patch: Partial<CanvasStore> = {}) => {
    trackRemovals(get().pages, pages)
    set({ pages, ...patch })
    saving = savePagesToDB(pages)
      .then(retryOthers)
      .catch((error) => {
        console.error('Failed to save:', error)
      })
  }
  // 待っている間に次の保存が始まったら、それも待つ
  const waitForSave = async (): Promise<void> => {
    const current = saving
    await current
    if (saving !== current) await waitForSave()
  }
  const updatePage = (id: string, patch: Partial<Page>) =>
    commit(get().pages.map((page) => (page.id === id ? { ...page, ...patch } : page)))

  return {
    pages: createDefaultPages(),
    currentPageId: DEFAULT_PAGE_ID,
    loadedPageId: null,
    pagesInitialized: false,
    pagesInitStarted: false,
    saveErrors: {},
    isSaveErrorClosed: false,
    setSaveError: (record, error) => {
      const { saveErrors, isSaveErrorClosed } = get()
      if ((saveErrors[record] ?? null) === error) return
      const next = { ...saveErrors, [record]: error }
      // 理由が変わったら、閉じてあっても、もう一度説明を出す
      const isSame = getSaveError(next) === getSaveError(saveErrors)
      set({ saveErrors: next, isSaveErrorClosed: isSaveErrorClosed && isSame })
    },
    setSaveErrorClosed: (isSaveErrorClosed) => set({ isSaveErrorClosed }),
    markPageEdited: () => {
      editedPageId = get().loadedPageId
    },
    saveCurrentPage: () => {
      const { fabricCanvas: canvas, currentPageId, loadedPageId, layers } = get()
      // canvas が現在ページの内容を保持しているとき（loadedPageId === currentPageId）のみ保存する。
      // 高速切替(A→B→A)中は canvas がまだ旧ページを表示しているため、無条件に保存すると
      // 別ページの内容で誤上書きしデータが壊れる。
      if (!canvas || loadedPageId !== currentPageId) return true
      let canvasData: string
      try {
        canvasData = stringifyCanvas(canvas)
      } catch (error) {
        console.error('Failed to serialize the page:', error)
        get().setSaveError('pages', toWriteError(error))
        return false
      }
      // 書いている途中でも、一覧の名前は、書いた所までの文字に合わせて残す
      const writing = getActiveEditor(canvas) && getActiveTarget(canvas)
      const named = writing ? refreshLayer(writing, layers) : layers
      const rev = editedPageId === currentPageId ? createPageRev() : undefined
      editedPageId = null
      get().updatePageData(currentPageId, canvasData, named, rev)
      return true
    },
    saveNow: async () => {
      get().saveCurrentPage()
      await waitForSave()
      const { saveErrors, currentPageId, loadedPageId, showNotice } = get()
      if (getSaveError(saveErrors)) set({ isSaveErrorClosed: false })
      // ページを開き終えるまでは、描いたものをまだ保存できない
      else if (loadedPageId !== currentPageId) showNotice(NOTICE_LABELS.notSavedYet)
      else if (!isCloudActive(get())) showNotice(NOTICE_LABELS.saved)
      else {
        showNotice(NOTICE_LABELS.savedAndSyncing)
        void get().syncCloud()
      }
    },
    loadNotice: null,
    setLoadNotice: (loadNotice) => set({ loadNotice }),
    addPage: (name) => {
      const { pages } = get()
      const id = createPageId()
      const page: Page = {
        id,
        name: name ?? nextPageName(pages),
        canvasData: null,
        layers: [],
        rev: createPageRev(),
      }
      commit([...pages, page])
      return id
    },
    renamePage: (id, name) => {
      const trimmed = name.trim()
      if (trimmed) updatePage(id, { name: trimmed })
    },
    movePage: (id, index) => {
      const pages = reorderPages(get().pages, id, index)
      if (pages !== get().pages) commit(pages)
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
      // 書き出せなければ、描いたものが無くならないよう、いまのページに残る
      if (!get().saveCurrentPage()) return

      // ページ切り替え時は履歴をクリア
      get().clearHistory()
      set({ currentPageId: id })
    },
    setLoadedPageId: (id) => set({ loadedPageId: id }),
    updatePageNotes: (id, notes) => updatePage(id, { notes }),
    updatePageData: (id, canvasData, layers, rev) =>
      updatePage(id, { canvasData, layers, ...(rev && { rev }) }),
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
          rev: createPageRev(),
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
      onSaveStatusChange(get().setSaveError)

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
