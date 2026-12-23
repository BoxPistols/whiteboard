import { useEffect } from 'react'
import { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import { addDraft } from '@/lib/editor/drafts'
import { finishTool, getDrawPoint, isPrimaryDown } from '@/lib/editor/drawing'
import { SELECTION_COLOR } from '@/lib/editor/uiColors'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor } from '@/lib/text/writing'

// これより横に広くドラッグしたら、その幅で折り返す文字にする（画面上の px）
const MIN_DRAG_WIDTH_PX = 24
const GUIDE_DASH = 4

interface Draft {
  start: Point2D
  guide: fabric.Rect | null
}

// 文字を置く。クリックならその場から、ドラッグなら描いた幅で折り返す文字として書き始める
export const useTextTool = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let draft: Draft | null = null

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
      draft = { start: getDrawPoint(canvas, event.e), guide: null }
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

    const handleUp = () => {
      if (!draft || isActionCancelled(canvas)) return
      const { start, guide } = draft
      const width = guide?.width
      const point = guide ? { x: guide.left ?? start.x, y: guide.top ?? start.y } : start
      discard()
      finishTool()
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
