import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { CANVAS_CLOSE_EVENT, listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import {
  ACTION_CANCEL_EVENT,
  cancelPointerAction,
  isPointerActionActive,
} from '@/lib/canvas/pointerAction'
import { isContentOutOfView } from '@/lib/canvas/viewport'
import { parsePage, showPage } from '@/lib/editor/pageContent'
import { getBoardColor } from '@/lib/editor/boardTone'
import { hasSameContent, mergeSavedPages } from '@/lib/editor/pageList'
import { reconcileLayers } from '@/lib/editor/reconcileLayers'
import { rememberView, restoreView } from '@/lib/editor/viewMemory'
import { dropGroupSessions } from '@/lib/groups/groupEditing'
import { LOADING_PAGE_ID } from '@/lib/slices/pagesSlice'
import { keepUnsaved, loadPagesFromDB, onSavedElsewhere, type SavedRecord } from '@/lib/storage'
import { useCanvasStore } from '@/lib/store'
import { isBoardRecorded, isPageEdited } from '@/lib/sync/pageEdits'
import type { Page } from '@/lib/storeHelpers'
import { getActiveEditor, stopTextEditing } from '@/lib/text/writing'
import { readWritingPlace, resumeWriting } from '@/lib/text/resumeWriting'
import { createBoardAccess } from './boardAccess'

const SAVE_DELAY_MS = 500

const listIds = (canvas: fabric.Canvas): string[] =>
  canvas.getObjects().flatMap((o) => o.data?.id ?? [])

// 現在のページの読み込みと自動保存。別のタブやクラウドで変わった内容の取り込み
export const usePageSync = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { getState, setState } = useCanvasStore
    let isDisposed = false
    let isLoading = false
    let loadedId: string | null = null
    const unreadableIds = new Set<string>()
    let saveTimer: ReturnType<typeof setTimeout> | undefined
    let pagesTimer: ReturnType<typeof setTimeout> | undefined
    let instancesTimer: ReturnType<typeof setTimeout> | undefined
    // 別のタブの内容を取り込んでいる処理の数
    let adoptingCount = 0

    // 読み込みや取り込みを行う。終わるまでは保存も履歴の記録もしない
    // （途中の内容で別のページを上書きしたり、取り込んだだけの内容を保存し返したりしないため）。
    // resume は、取り込んだ内容を記録した後に行う
    const runQuietly = async (task: () => Promise<void>, resume?: () => void) => {
      if (isLoading || isDisposed) return
      isLoading = true
      try {
        await task()
        if (isDisposed) return
        canvas.requestRenderAll()
        getState().amendHistory()
        resume?.()
      } finally {
        isLoading = false
      }
    }

    const save = () => {
      clearTimeout(saveTimer)
      saveTimer = undefined
      const { pagesInitialized, isUndoRedoAction, currentPageId, saveCurrentPage } = getState()
      if (!pagesInitialized || isLoading || loadedId !== currentPageId) return
      if (isUndoRedoAction) scheduleSave()
      else saveCurrentPage()
    }
    const scheduleSave = () => {
      clearTimeout(saveTimer)
      saveTimer = setTimeout(save, SAVE_DELAY_MS)
    }
    // 利用者が変えた内容を保存する
    const scheduleEdit = () => {
      getState().markPageEdited()
      scheduleSave()
    }
    const keepViewAs = (pageId: string, pages: Page[]) =>
      rememberView(
        canvas,
        pageId,
        pages.map((p) => p.id)
      )
    const keepView = () => {
      if (loadedId) keepViewAs(loadedId, getState().pages)
    }
    // 閉じられてもよい状態にする。まだ残せていない変更があれば false
    const flush = (): boolean => {
      if (saveTimer) save()
      keepView()
      return keepUnsaved()
    }

    // 読み込んでいる間に、すべて消すなどして、別の内容になっていないか
    const isLatest = (page: Page): boolean => {
      const latest = getState().pages.find((p) => p.id === page.id)
      return !!latest && hasSameContent(latest, page)
    }
    // 途中でやめたときは loadedId が null のままになり、openCurrentPage が読み直す
    const loadPage = async (page: Page): Promise<void> => {
      const { id: pageId } = page
      // 読み取れないときは、いまの内容に触れる前にここで例外になる
      const content = parsePage(page)
      keepView()
      loadedId = null
      // 前のページで始点だけを置いた線を、開いたページに引かないようにする
      if (isPointerActionActive(canvas)) cancelPointerAction(canvas)
      // 読み込む前の記録に戻すと、開いたページを別の内容で上書きしてしまう
      getState().clearHistory()
      getState().setLoadedPageId(LOADING_PAGE_ID)
      canvas.discardActiveObject()
      dropGroupSessions(canvas)
      setState({ openGroupIds: [], selectedLayerIds: [] })
      getState().setLayers(page.layers ?? [])
      const brokenCount = await showPage(canvas, content)
      if (isDisposed || !isLatest(page)) return
      if (brokenCount > 0) getState().setLoadNotice('brokenObjects')
      // 読み込みで消えたり巻き戻ったりした背景を、いまの設定に戻す
      canvas.backgroundColor = getBoardColor(getState())
      // 部品の編集の途中なら、先に再開する。編集している部品の抜けた所が、並べ直しで詰まってしまうため
      if (!getState().componentEdit) getState().restoreComponentEdit()
      await getState().syncCanvasInstances()
      if (isDisposed || !isLatest(page)) return
      getState().setLayers(reconcileLayers(canvas, getState().layers))
      getState().syncLayerOrder()
      // 初めて開くページや、前に見ていた場所に何も無いときは、全体が入るようにする
      const isRestored = restoreView(canvas, pageId)
      getState().setZoomValue(Math.round(canvas.getZoom() * 100))
      if (!isRestored || isContentOutOfView(canvas)) getState().zoomToFit()
      loadedId = pageId
      getState().setLoadedPageId(pageId)
      // 閉じるときの処理ができずに終わっても、次はこのページが開くようにする
      keepView()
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
      const { pagesInitialized, isUndoRedoAction, currentPageId } = getState()
      // 取り消しの途中で読み込むと、後から前のページの内容が重なる。終わってから読み込む
      if (!pagesInitialized || isUndoRedoAction || loadedId === currentPageId) return
      await runQuietly(async () => {
        await openCurrentPage()
        if (!isDisposed) getState().restoreComponentEdit()
      })
    }

    // 保存できていない変更があるうちは、別のタブの内容で読み直さず、手元の内容を残す。
    // 前の内容を読めないとき（unreadable）は、控えた分を、同じ状態のタブとそろえる
    const hasUnsaved = (record: SavedRecord) => {
      const error = getState().saveErrors[record]
      return !!error && error !== 'unreadable'
    }
    // まだ保存していない変更があるか、動かしている・取り消しているなどの途中か
    const isBusy = () => {
      const { pagesInitialized, isUndoRedoAction } = getState()
      return (
        !pagesInitialized ||
        isLoading ||
        isUndoRedoAction ||
        !!saveTimer ||
        isPointerActionActive(canvas)
      )
    }
    // 別のタブの内容を取り込み終えるまで、手元の古い内容をクラウドに送らないようにする
    const adopt = async (task: () => Promise<void>) => {
      adoptingCount += 1
      try {
        await task()
      } finally {
        adoptingCount -= 1
      }
    }
    const adoptPagesLater = () => {
      clearTimeout(pagesTimer)
      pagesTimer = setTimeout(() => {
        pagesTimer = undefined
        if (isBusy()) adoptPagesLater()
        else void adoptPages()
      }, SAVE_DELAY_MS)
    }
    // 開いているページを、別のタブで保存された内容で読み直す。
    // 書いている文字は、保存できているところまでで区切り、部品の編集は読み直した後に続ける
    const reopenPage = async (pages: Page[], pageId: string, { isCopy = false } = {}) => {
      const { componentEdit } = getState()
      keepView()
      // いまのページを分けたものを開くときは、同じ場所を見せる
      if (isCopy) keepViewAs(pageId, pages)
      loadedId = null
      // 区切るために消した空の文字などで、別のタブの内容を、手元の古い内容で上書きしないようにする
      getState().setLoadedPageId(LOADING_PAGE_ID)
      stopTextEditing(canvas)
      getState().exitAllGroups()
      const knownIds = new Set(listIds(canvas))
      setState({ pages, currentPageId: pageId })
      await openCurrentPage()
      if (isDisposed) return
      const session = componentEdit
      // 別のタブで部品を編集していても、このタブの編集としては続けない（両方で終えると、部品が二重に残る）
      if (!session) setState({ componentEdit: null })
      else {
        // 別のタブで描いたものが、部品の中身に数えられないようにする
        const added = listIds(canvas).filter((id) => !knownIds.has(id))
        setState({ componentEdit: { ...session, baselineIds: [...session.baselineIds, ...added] } })
        getState().restoreComponentEdit()
      }
    }
    // 別のタブで保存されたページに合わせる。古い内容のまま保存すると、別のタブの作業を消してしまう
    const adoptPages = () => adopt(readSavedPages)
    const readSavedPages = async () => {
      if (hasUnsaved('pages')) return
      let saved: Page[] | null
      try {
        saved = await loadPagesFromDB()
      } catch (e) {
        console.error('Failed to read the pages saved in another tab:', e)
        if (!isDisposed) adoptPagesLater()
        return
      }
      if (!saved || isDisposed) return
      const { pages, currentPageId } = getState()
      const open = pages.find((p) => p.id === currentPageId)
      if (open && isBusy()) {
        setState({ pages: mergeSavedPages(saved, open) })
        adoptPagesLater()
        return
      }
      const next = saved.find((p) => p.id === currentPageId) ?? saved[0]
      if (open?.id === next.id && hasSameContent(open, next)) {
        setState({ pages: saved })
        return
      }
      const place = readWritingPlace(canvas)
      await runQuietly(
        () => reopenPage(saved, next.id),
        () => place && resumeWriting(canvas, place)
      )
    }
    // 置いてある部品を、別のタブで直された内容に合わせる。作り直すため、手が空くまで待つ
    const refreshInstances = () => {
      clearTimeout(instancesTimer)
      if (isBusy() || !!getState().componentEdit || !!getActiveEditor(canvas)) {
        instancesTimer = setTimeout(refreshInstances, SAVE_DELAY_MS)
        return
      }
      void runQuietly(async () => {
        await getState().syncCanvasInstances()
        await openCurrentPage()
      })
    }
    const adoptComponents = () => adopt(readSavedComponents)
    const readSavedComponents = async () => {
      if (hasUnsaved('library')) return
      try {
        await getState().loadSavedComponents({ isReload: true })
      } catch (e) {
        console.error('Failed to read the components saved in another tab:', e)
        return
      }
      if (isDisposed) return
      // 操作の途中でもすぐに直す。後回しにすると、その間の取り消しで、別のタブの変更まで巻き戻る
      getState().rebaseHistory()
      refreshInstances()
    }

    const handleChange = ({ target }: CanvasEvent) => {
      // 描きかけの図形や入力欄など、保存されない要素の出し入れでは動かさない
      if (target?.excludeFromExport || isLoading) return
      const { pagesInitialized, isUndoRedoAction, scheduleHistory } = getState()
      if (!pagesInitialized) return
      scheduleEdit()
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

    // 保存を済ませて、以後は何もしない。画面が例外で外れたときなど、フックの片付けの順番では
    // キャンバスが先に空になるため、その前の知らせ（CANVAS_CLOSE_EVENT）で行う
    const close = () => {
      if (isDisposed) return
      flush()
      isDisposed = true
      getState().setBoardAccess(null)
      // 作り直された空のキャンバスを、開いているページの内容とみなさないようにする
      getState().setLoadedPageId(LOADING_PAGE_ID)
      clearTimeout(pagesTimer)
      clearTimeout(instancesTimer)
      unlisten()
      unlistenTabs()
      unsubscribe()
      document.removeEventListener('visibilitychange', handleHidden)
      window.removeEventListener('beforeunload', handleLeave)
      window.removeEventListener('pagehide', handleClose)
    }

    const unlisten = listen(canvas, {
      [CANVAS_CLOSE_EVENT]: close,
      'object:modified': handleChange,
      'object:added': handleChange,
      'object:removed': handleChange,
      // 文字の入力中に閉じても、書いた分が残るようにする
      'text:changed': () => {
        if (!isLoading) scheduleEdit()
      },
      // 引いている途中の姿が保存されていることがあるため、やめて元に戻したら保存し直す
      [ACTION_CANCEL_EVENT]: () => {
        if (!isLoading && internalsOf(canvas)._currentTransform) scheduleEdit()
      },
      // 書いた内容は text:changed と履歴の記録で分かる。何も書かずに終えただけなら、変えたことにしない
      'text:editing:exited': () => {
        if (isLoading || !getState().pagesInitialized) return
        scheduleSave()
        getState().scheduleHistory()
      },
    })
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      const isSamePage = state.currentPageId === previous.currentPageId
      const isReady =
        state.pagesInitialized !== previous.pagesInitialized ||
        state.isUndoRedoAction !== previous.isUndoRedoAction
      if (!isSamePage || isReady) void syncPage()
      const isChanged = state.layers !== previous.layers || isBoardRecorded(state, previous)
      if (isLoading || !isSamePage || !isChanged) return
      if (isPageEdited(state, previous)) scheduleEdit()
      else scheduleSave()
    })
    const unlistenTabs = onSavedElsewhere((record) => {
      if (record === 'library') void adoptComponents()
      else if (getState().pagesInitialized) void adoptPages()
      else adoptPagesLater()
    })
    getState().setBoardAccess(
      createBoardAccess({
        canvas,
        isSettled: () =>
          !isBusy() && !pagesTimer && adoptingCount === 0 && loadedId === getState().currentPageId,
        runQuietly,
        reopenPage,
        refreshInstances,
      })
    )
    document.addEventListener('visibilitychange', handleHidden)
    window.addEventListener('beforeunload', handleLeave)
    window.addEventListener('pagehide', handleClose)
    void syncPage()
    return close
  }, [canvas])
}
