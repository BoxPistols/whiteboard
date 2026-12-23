import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { ACTION_CANCEL_EVENT, isPointerActionActive } from '@/lib/canvas/pointerAction'
import { stringifyCanvas } from '@/lib/canvas/serialize'
import { isContentOutOfView } from '@/lib/canvas/viewport'
import { parsePage, showPage } from '@/lib/editor/pageContent'
import { hasSameContent, mergeSavedPages } from '@/lib/editor/pageList'
import { reconcileLayers } from '@/lib/editor/reconcileLayers'
import { rememberView, restoreView } from '@/lib/editor/viewMemory'
import { dropGroupSessions } from '@/lib/groups/groupEditing'
import { LOADING_PAGE_ID } from '@/lib/slices/pagesSlice'
import { getDefaultBackground } from '@/lib/slices/themeSlice'
import { keepUnsaved, loadPagesFromDB, onSavedElsewhere } from '@/lib/storage'
import { useCanvasStore } from '@/lib/store'
import type { Page } from '@/lib/storeHelpers'
import { getTextSession } from '@/lib/text/inlineEditor'

const SAVE_DELAY_MS = 500

// 現在のページの読み込みと自動保存。別のタブで保存された内容の取り込み
export const usePageSync = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { getState, setState } = useCanvasStore
    let isDisposed = false
    let isLoading = false
    let loadedId: string | null = null
    const unreadableIds = new Set<string>()
    let saveTimer: ReturnType<typeof setTimeout> | undefined
    let adoptTimer: ReturnType<typeof setTimeout> | undefined

    // 読み込みや取り込みを行う。終わるまでは保存も履歴の記録もしない
    // （途中の内容で別のページを上書きしたり、取り込んだだけの内容を保存し返したりしないため）
    const runQuietly = async (task: () => Promise<void>) => {
      if (isLoading || isDisposed) return
      isLoading = true
      try {
        await task()
        if (isDisposed) return
        canvas.requestRenderAll()
        getState().saveHistory()
      } finally {
        isLoading = false
      }
    }

    const save = () => {
      clearTimeout(saveTimer)
      saveTimer = undefined
      const { pagesInitialized, isUndoRedoAction, currentPageId, layers, updatePageData } =
        getState()
      if (!pagesInitialized || isLoading || loadedId !== currentPageId) return
      if (isUndoRedoAction) {
        scheduleSave()
        return
      }
      try {
        updatePageData(currentPageId, stringifyCanvas(canvas), layers)
      } catch (e) {
        console.error('Auto-save serialization failed:', e)
        // 画像が多く、1つの文字列に収まらないときは RangeError になる
        const saveError = e instanceof RangeError ? 'full' : 'blocked'
        setState({ saveStatus: 'error', saveError })
      }
    }
    const scheduleSave = () => {
      clearTimeout(saveTimer)
      saveTimer = setTimeout(save, SAVE_DELAY_MS)
    }
    const keepView = () => {
      if (!loadedId) return
      rememberView(
        canvas,
        loadedId,
        getState().pages.map((p) => p.id)
      )
    }
    // 閉じられてもよい状態にする。まだ残せていない変更があれば false
    const flush = (): boolean => {
      if (saveTimer) save()
      keepView()
      return keepUnsaved()
    }

    const loadPage = async (page: Page): Promise<void> => {
      const { id: pageId } = page
      // 読み取れないときは、いまの内容に触れる前にここで例外になる
      const content = parsePage(page)
      keepView()
      loadedId = null
      getState().setLoadedPageId(LOADING_PAGE_ID)
      canvas.discardActiveObject()
      dropGroupSessions(canvas)
      setState({ openGroupIds: [], selectedLayerIds: [] })
      getState().setLayers(page.layers ?? [])
      const brokenCount = await showPage(canvas, content)
      if (isDisposed) return
      if (brokenCount > 0) getState().setLoadNotice('brokenObjects')
      // 読み込みで消えたり巻き戻ったりした背景を、いまの設定に戻す
      const { canvasBackground, theme } = getState()
      canvas.backgroundColor = canvasBackground || getDefaultBackground(theme)
      await getState().syncCanvasInstances()
      if (isDisposed) return
      getState().setLayers(reconcileLayers(canvas, getState().layers))
      getState().syncLayerOrder()
      // 初めて開くページや、前に見ていた場所に何も無いときは、全体が入るようにする
      const isRestored = restoreView(canvas, pageId)
      getState().setZoomValue(Math.round(canvas.getZoom() * 100))
      if (!isRestored || isContentOutOfView(canvas)) getState().zoomToFit()
      loadedId = pageId
      getState().setLoadedPageId(pageId)
    }

    // 開けないページは、上書きしないよう残したまま、前にいたページかほかのページへ移る
    const leavePage = (id: string, previousId: string | null) => {
      unreadableIds.add(id)
      const { pages, addPage, setLoadNotice } = getState()
      const readable = pages.filter((p) => !unreadableIds.has(p.id))
      const next = readable.find((p) => p.id === previousId) ?? readable[0]
      setState({ currentPageId: next?.id ?? addPage() })
      setLoadNotice('brokenPage')
    }

    // 読み込みの途中で別のページに切り替わったら、終わった後に最新のページを読み直す
    const openCurrentPage = async () => {
      while (!isDisposed && loadedId !== getState().currentPageId) {
        const { pages, currentPageId } = getState()
        const page = pages.find((p) => p.id === currentPageId)
        if (!page) return
        const previousId = loadedId
        try {
          await loadPage(page)
        } catch (e) {
          console.error('Failed to open a page:', e)
          leavePage(currentPageId, previousId)
        }
      }
    }
    const syncPage = async () => {
      if (!getState().pagesInitialized) return
      await runQuietly(async () => {
        await openCurrentPage()
        if (!isDisposed) getState().restoreComponentEdit()
      })
    }

    // 操作の途中か、まだ保存していない変更があるか
    const isBusy = () => {
      const { pagesInitialized, isUndoRedoAction, componentEdit } = getState()
      return (
        !pagesInitialized ||
        isLoading ||
        isUndoRedoAction ||
        !!saveTimer ||
        !!componentEdit ||
        isPointerActionActive(canvas) ||
        !!getTextSession(canvas)
      )
    }
    const adoptWhenIdle = () => {
      clearTimeout(adoptTimer)
      adoptTimer = setTimeout(() => {
        if (isBusy()) adoptWhenIdle()
        else void adoptPages()
      }, SAVE_DELAY_MS)
    }
    // 別のタブで保存されたページに合わせる。古い内容のまま保存すると、別のタブの作業を消してしまう
    const adoptPages = async () => {
      // 保存できていない変更があるうちは、手元の内容を残す
      if (getState().saveError) return
      const saved = await loadPagesFromDB()
      if (!saved || isDisposed) return
      const { pages, currentPageId } = getState()
      const open = pages.find((p) => p.id === currentPageId)
      if (open && isBusy()) {
        setState({ pages: mergeSavedPages(saved, open) })
        adoptWhenIdle()
        return
      }
      const next = saved.find((p) => p.id === currentPageId) ?? saved[0]
      if (open && hasSameContent(open, next)) {
        setState({ pages: saved })
        return
      }
      await runQuietly(async () => {
        keepView()
        loadedId = null
        getState().clearHistory()
        setState({ pages: saved, currentPageId: next.id })
        await openCurrentPage()
      })
    }
    const adoptComponents = async () => {
      await getState().loadSavedComponents({ isReload: true })
      if (isDisposed || isBusy()) return
      await runQuietly(async () => {
        // 取り消しで、別のタブの変更まで巻き戻さないようにする
        getState().clearHistory()
        await getState().syncCanvasInstances()
        await openCurrentPage()
      })
    }

    const handleChange = ({ target }: CanvasEvent) => {
      // 描きかけの図形や入力欄など、保存されない要素の出し入れでは動かさない
      if (target?.excludeFromExport || isLoading) return
      const { pagesInitialized, isUndoRedoAction, scheduleHistory } = getState()
      if (!pagesInitialized) return
      scheduleSave()
      if (!isUndoRedoAction) scheduleHistory()
    }
    const handleHidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    // 閉じるときは、書きかけの文字も書き終えた形で残す
    const handleClose = () => {
      getState().commitEdits()
      flush()
    }
    // 画像が多くて控えきれないときなどに限り、閉じてよいかをブラウザに確かめてもらう
    const handleLeave = (e: BeforeUnloadEvent) => {
      if (!flush()) e.preventDefault()
    }

    const unlisten = listen(canvas, {
      'object:modified': handleChange,
      'object:added': handleChange,
      'object:removed': handleChange,
      // 文字の入力中に閉じても、書いた分が残るようにする
      'text:changed': () => {
        if (!isLoading) scheduleSave()
      },
      // 引いている途中の姿が保存されていることがあるため、やめて元に戻したら保存し直す
      [ACTION_CANCEL_EVENT]: () => {
        if (!isLoading && internalsOf(canvas)._currentTransform) scheduleSave()
      },
      'text:editing:exited': handleChange,
    })
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      const isSamePage = state.currentPageId === previous.currentPageId
      if (!isSamePage || state.pagesInitialized !== previous.pagesInitialized) void syncPage()
      // 描き終えた図形のように、要素の出し入れを伴わない変更も保存する（最初の記録は変更ではない）
      const isRecorded = state.history !== previous.history && state.historyIndex > 0
      if (!isLoading && isSamePage && (state.layers !== previous.layers || isRecorded)) {
        scheduleSave()
      }
    })
    const unlistenTabs = onSavedElsewhere((record) => {
      if (record === 'library') void adoptComponents()
      else if (getState().pagesInitialized) void adoptPages()
      else adoptWhenIdle()
    })
    document.addEventListener('visibilitychange', handleHidden)
    window.addEventListener('beforeunload', handleLeave)
    window.addEventListener('pagehide', handleClose)
    void syncPage()
    return () => {
      flush()
      isDisposed = true
      clearTimeout(adoptTimer)
      unlisten()
      unlistenTabs()
      unsubscribe()
      document.removeEventListener('visibilitychange', handleHidden)
      window.removeEventListener('beforeunload', handleLeave)
      window.removeEventListener('pagehide', handleClose)
    }
  }, [canvas])
}
