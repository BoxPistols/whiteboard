import { useEffect } from 'react'
import { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import { addDraft } from '@/lib/editor/drafts'
import { finishTool, getDrawPoint, isPrimaryDown } from '@/lib/editor/drawing'
import { SELECTION_COLOR } from '@/lib/editor/uiColors'
import { findWritingPlace, getTextMargin, startWritingIn } from '@/lib/editor/writingPlace'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor } from '@/lib/text/writing'

// これより横に広くドラッグしたら、その幅で折り返す文字にする（画面上の px）
const MIN_DRAG_WIDTH_PX = 24
const GUIDE_DASH = 4

interface Draft {
  // 押した位置と、それをグリッドに合わせた、文字を置く位置
  pressed: Point2D
  start: Point2D
  guide: fabric.Rect | null
}

// 文字を書く。クリックなら、そこにある文字や図形に書き足し、無ければその場に新しく置く。
// ドラッグなら、描いた幅で折り返す新しい文字にする
export const useTextTool = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let draft: Draft | null = null
    // 中の文字を書くために、この道具で開いたグループ
    let openedIds: string[] | null = null

    const discard = () => {
      const guide = draft?.guide
      draft = null
      setCustomAction(canvas, false)
      if (guide) canvas.remove(guide)
    }

    const handleDown = (event: CanvasEvent) => {
      if (useCanvasStore.getState().selectedTool !== 'text' || !isPrimaryDown(event)) return
      // 道具を固定したまま、書いている文字を押したときは、そのまま書き続ける
      if (getActiveEditor(canvas)) return
      const pressed = canvas.getPointer(event.e)
      draft = { pressed, start: getDrawPoint(canvas, event.e), guide: null }
      setCustomAction(canvas, true)
    }

    const handleMove = (event: CanvasEvent) => {
      if (!draft) return
      const { start } = draft
      const zoom = canvas.getZoom()
      const { x, y } = canvas.getPointer(event.e)
      if (!draft.guide) {
        if (Math.abs(x - start.x) * zoom < MIN_DRAG_WIDTH_PX) return
        draft.guide = new fabric.Rect({
          fill: 'transparent',
          stroke: SELECTION_COLOR,
          strokeWidth: 1 / zoom,
          strokeDashArray: [GUIDE_DASH / zoom, GUIDE_DASH / zoom],
          objectCaching: false,
        })
        addDraft(canvas, draft.guide)
      }
      draft.guide.set({
        left: Math.min(start.x, x),
        top: Math.min(start.y, y),
        width: Math.abs(x - start.x),
        height: Math.abs(y - start.y),
      })
      canvas.requestRenderAll()
    }

    // 開いたままのグループには、次に置く文字まで入ってしまうため、先に閉じる
    const closeOpened = () => {
      const { openGroupIds, exitAllGroups } = useCanvasStore.getState()
      if (openedIds === openGroupIds) exitAllGroups()
      openedIds = null
    }

    const writeInPlace = (point: Point2D, e: Event): boolean => {
      const place = findWritingPlace(canvas, point, getTextMargin(e))
      const before = useCanvasStore.getState().openGroupIds
      if (!place || !startWritingIn(canvas, place, false)) return false
      const { openGroupIds } = useCanvasStore.getState()
      if (openGroupIds !== before) openedIds = openGroupIds
      // 押した所から書き足す
      getActiveEditor(canvas)?.setCursorByClick(e)
      return true
    }

    const handleUp = (event: CanvasEvent) => {
      if (!draft || isActionCancelled(canvas)) return
      const { pressed, start, guide } = draft
      const width = guide?.width
      const point = guide ? { x: guide.left ?? start.x, y: guide.top ?? start.y } : start
      discard()
      finishTool()
      closeOpened()
      if (!guide && writeInPlace(pressed, event.e)) return
      const text = createTextAt(point, { width })
      useCanvasStore.getState().insertObjects([text], { record: false })
      startTextEditing(canvas, text)
    }

    const unlisten = listen(canvas, {
      'mouse:down': handleDown,
      'mouse:move': handleMove,
      'mouse:up': handleUp,
      [ACTION_CANCEL_EVENT]: discard,
    })
    return () => {
      discard()
      unlisten()
    }
  }, [canvas])
}
