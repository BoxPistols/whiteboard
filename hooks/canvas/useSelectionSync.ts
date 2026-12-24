import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { ENDPOINT_MOVE_EVENT, listen } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { toObjectIds } from '@/lib/editor/layerSelection'
import { MULTI_SELECTION_ID, readSelectionProps, selectedObjectsOf } from '@/lib/editor/objectProps'
import { useCanvasStore } from '@/lib/store'
import { getActiveTarget } from '@/lib/text/editingOwner'

const CHANGE_EVENTS = [
  'object:moving',
  'object:scaling',
  'object:rotating',
  'object:resizing',
  ENDPOINT_MOVE_EVENT,
  ACTION_CANCEL_EVENT,
  'object:modified',
  'text:changed',
]

const COLOR_SOURCES = ['theme', 'canvasBackground', 'tokensData'] as const

// 新しく置いた要素は、選択された後にレイヤーが作られることがある。後から対応付ける
const syncLayerIds = (canvas: fabric.Canvas): void => {
  const active = getActiveTarget(canvas)
  if (!active) return
  const { layers, selectedLayerIds, setSelectedLayerIds } = useCanvasStore.getState()
  const ids = new Set(selectedObjectsOf(active).flatMap((o) => o.data?.id ?? []))
  // 一覧でフォルダを選ぶと、ボードではその中身が選ばれる。選択を中身のレイヤーへ移さない
  const listed = new Set(toObjectIds(layers, selectedLayerIds))
  const isListed = ids.size > 0 && [...ids].every((id) => listed.has(id))
  if (!isListed) setSelectedLayerIds(layers.filter((l) => ids.has(l.objectId)).map((l) => l.id))
}

// ボードで選んでいるものを、パネルや操作バーが読むストアへ伝える
export const useSelectionSync = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let frame = 0

    const syncProps = () => {
      frame = 0
      const active = getActiveTarget(canvas)
      const { setSelectedObjectProps } = useCanvasStore.getState()
      setSelectedObjectProps(active ? readSelectionProps(active) : null)
    }

    const syncSelection = () => {
      const active = getActiveTarget(canvas)
      const { layers, isUndoRedoAction, setSelectedObjectId, setSelectedLayerIds } =
        useCanvasStore.getState()
      const ids = new Set(active ? selectedObjectsOf(active).flatMap((o) => o.data?.id ?? []) : [])
      setSelectedLayerIds(layers.filter((l) => ids.has(l.objectId)).map((l) => l.id))
      // 取り消しの途中で選択が空になっても、パネルは変えない。作り直すと、欄のフォーカスが外れる
      if (isUndoRedoAction) return
      if (active?.type === 'activeSelection') setSelectedObjectId(MULTI_SELECTION_ID)
      else setSelectedObjectId(active?.data?.id ?? null)
      syncProps()
    }

    // ドラッグ中は何度も呼ばれるため、画面の更新1回につき1度だけ読み直す
    const scheduleProps = () => {
      if (!frame) frame = requestAnimationFrame(syncProps)
    }

    const unlisten = listen(canvas, {
      'selection:created': syncSelection,
      'selection:updated': syncSelection,
      'selection:cleared': syncSelection,
      // 空のフォルダなど、一覧でだけ選んでいるときは、余白を押しても選択解除のイベントが起きない
      'mouse:down': () => {
        if (!canvas.getActiveObject()) syncSelection()
      },
      ...Object.fromEntries(CHANGE_EVENTS.map((name) => [name, scheduleProps])),
    })
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      if (previous.isUndoRedoAction && !state.isUndoRedoAction) syncSelection()
      if (!canvas.getActiveObject()) return
      if (state.layers !== previous.layers) syncLayerIds(canvas)
      // 明暗やトークンの変更では、イベントを出さずに要素の色だけが変わる
      if (COLOR_SOURCES.some((key) => state[key] !== previous[key])) scheduleProps()
    })
    return () => {
      cancelAnimationFrame(frame)
      unlisten()
      unsubscribe()
    }
  }, [canvas])
}
