import { useEffect } from 'react'
import { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import { addDraft } from '@/lib/editor/drafts'
import { finishTool, isPrimaryDown, toDrawPoint } from '@/lib/editor/drawing'
import { createPointSnapper, type PointSnap, type PointSnapper } from '@/lib/editor/pointSnap'
import { showSnapGuides } from '@/lib/editor/snapGuides'
import { SELECTION_COLOR } from '@/lib/editor/uiColors'
import { findWritingPlace, getTextMargin, startWritingIn } from '@/lib/editor/writingPlace'
import { boxOfPoints } from '@/lib/geometry/absolute'
import type { Point2D } from '@/lib/geometry/linear'
import { keepAligned } from '@/lib/snapping'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor } from '@/lib/text/writing'

// これより横に広くドラッグしたら、その幅で折り返す文字にする（画面上の px）
const MIN_DRAG_WIDTH_PX = 24
const GUIDE_DASH = 4

interface Draft {
  pressed: Point2D
  // 押した位置を、近くの要素の辺にそろえた、幅を決める範囲の角
  start: PointSnap
  snap: PointSnapper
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
      const snap = createPointSnapper(canvas)
      draft = { pressed, start: snap(event.e, pressed), snap, guide: null }
      setCustomAction(canvas, true)
    }

    const handleMove = (event: CanvasEvent) => {
      if (!draft) return
      const { pressed, start, snap } = draft
      const zoom = canvas.getZoom()
      const pointer = canvas.getPointer(event.e)
      if (!draft.guide) {
        if (Math.abs(pointer.x - pressed.x) * zoom < MIN_DRAG_WIDTH_PX) return
        draft.guide = new fabric.Rect({
          fill: 'transparent',
          stroke: SELECTION_COLOR,
          strokeWidth: 1 / zoom,
          strokeDashArray: [GUIDE_DASH / zoom, GUIDE_DASH / zoom],
          objectCaching: false,
        })
        addDraft(canvas, draft.guide)
      }
      // 高さは書いた文字で決まるため、そろえるのは幅だけ
      const end = snap(event.e, pointer, { x: true, y: false })
      const box = boxOfPoints([start.point, { x: end.point.x, y: pointer.y }])
      draft.guide.set(box)
      const lines = keepAligned([...start.guidesFor(box), ...end.guidesFor(box)], box)
      showSnapGuides(canvas, { lines })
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
      const { pressed, guide } = draft
      const width = guide?.width
      const point = guide ? { x: guide.left ?? 0, y: guide.top ?? 0 } : toDrawPoint(pressed)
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
