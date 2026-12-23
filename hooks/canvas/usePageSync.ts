import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import type { SerializedCanvas } from '@/lib/canvas/serialize'
import { stringifyCanvas } from '@/lib/canvas/serialize'
import { isContentOutOfView } from '@/lib/canvas/viewport'
import { reconcileLayers } from '@/lib/editor/reconcileLayers'
import { rememberView, restoreView } from '@/lib/editor/viewMemory'
import { dropGroupSessions } from '@/lib/groups/groupEditing'
import { migrateCanvasJson } from '@/lib/label/legacySticky'
import { getDefaultBackground } from '@/lib/slices/themeSlice'
import { useCanvasStore } from '@/lib/store'
import type { Page } from '@/lib/storeHelpers'

const SAVE_DELAY_MS = 500

const parsePage = (page: Page): SerializedCanvas | null => {
  if (!page.canvasData) return null
  const json = migrateCanvasJson(JSON.parse(page.canvasData) as SerializedCanvas)
  // 何も書かれないまま保存された文字は、見えないまま残るため取り除く
  const objects = json.objects.filter(
    (o) => !(o.type === 'textbox' && typeof o.text === 'string' && !o.text.trim())
  )
  return { ...json, objects }
}

const loadContent = (canvas: fabric.Canvas, content: SerializedCanvas | null): Promise<void> => {
  if (!content) {
    canvas.clear()
    return Promise.resolve()
  }
  return new Promise((resolve) => canvas.loadFromJSON(content, () => resolve()))
}

// 現在のページの読み込みと自動保存。
// 読み込みが終わるまでは保存も履歴の記録もしない（途中の内容で、別のページを上書きしないため）
export const usePageSync = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { getState } = useCanvasStore
    let isDisposed = false
    let isLoading = false
    let loadedId: string | null = null
    let saveTimer: ReturnType<typeof setTimeout> | null = null

    const save = () => {
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = null
      const { pagesInitialized, isUndoRedoAction, currentPageId, layers, updatePageData } =
        getState()
      if (!pagesInitialized || isLoading || loadedId !== currentPageId) return
      if (isUndoRedoAction) {
        scheduleSave()
        return
      }
      // 大量の画像があると書き出しに失敗しうる。失敗しても操作は続けられるようにする
      try {
        updatePageData(currentPageId, stringifyCanvas(canvas), layers)
      } catch (e) {
        console.error('Auto-save serialization failed:', e)
      }
    }
    const scheduleSave = () => {
      if (saveTimer) clearTimeout(saveTimer)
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
    const flush = () => {
      if (saveTimer) save()
      keepView()
    }

    const loadPage = async (pageId: string): Promise<void> => {
      const page = getState().pages.find((p) => p.id === pageId)
      if (!page) return
      keepView()
      canvas.discardActiveObject()
      dropGroupSessions(canvas)
      useCanvasStore.setState({ openGroupIds: [] })
      getState().setLayers(page.layers ?? [])
      try {
        await loadContent(canvas, parsePage(page))
      } catch (e) {
        console.error('Failed to load page canvas:', e)
        getState().setLayers([])
        canvas.clear()
      }
      if (isDisposed) return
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

    // 読み込みの途中で別のページに切り替わったら、終わった後に最新のページを読み直す
    const syncPage = async () => {
      if (isLoading || !getState().pagesInitialized) return
      isLoading = true
      try {
        while (!isDisposed && loadedId !== getState().currentPageId) {
          const target = getState().currentPageId
          await loadPage(target)
          if (loadedId !== target) break
        }
        if (isDisposed) return
        getState().restoreComponentEdit()
        canvas.requestRenderAll()
        getState().saveHistory()
      } finally {
        isLoading = false
      }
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

    const unlisten = listen(canvas, {
      'object:modified': handleChange,
      'object:added': handleChange,
      'object:removed': handleChange,
      // 文字の入力中に閉じても、書いた分が残るようにする
      'text:changed': () => {
        if (!isLoading) scheduleSave()
      },
      'text:editing:exited': handleChange,
    })
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      if (
        state.currentPageId !== previous.currentPageId ||
        state.pagesInitialized !== previous.pagesInitialized
      ) {
        void syncPage()
      }
      // 描き終えた図形のように、要素の出し入れを伴わない変更も保存する
      if (
        !isLoading &&
        state.currentPageId === previous.currentPageId &&
        (state.layers !== previous.layers || state.history !== previous.history)
      ) {
        scheduleSave()
      }
    })
    document.addEventListener('visibilitychange', handleHidden)
    window.addEventListener('pagehide', flush)
    void syncPage()
    return () => {
      flush()
      isDisposed = true
      unlisten()
      unsubscribe()
      document.removeEventListener('visibilitychange', handleHidden)
      window.removeEventListener('pagehide', flush)
    }
  }, [canvas])
}
