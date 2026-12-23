import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import { findConnection, showConnection } from '@/lib/connectors/connecting'
import { isMetaOrCtrlHeld } from '@/lib/dom/platform'
import { addDraft, releaseDraft } from '@/lib/editor/drafts'
import {
  finishTool,
  getDrawStyle,
  isClickDistance,
  isPrimaryDown,
  toDrawPoint,
} from '@/lib/editor/drawing'
import { pullLineEnd, type FixedEnd } from '@/lib/editor/lineEnd'
import { createPointSnapper } from '@/lib/editor/pointSnap'
import { createLinear, isLineTool } from '@/lib/editor/shapeFactory'
import { showSnapGuides } from '@/lib/editor/snapGuides'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'

interface Draft {
  line: fabric.Path
  pressed: Point2D
  // 描き始めた端
  start: FixedEnd
  released: Point2D
  // クリックで始点を置き、終点のクリックを待っているか
  isWaitingEnd: boolean
}

// 線と矢印を描く。図形の上から描き始める・図形の上で終えると、その図形につながる。
// ドラッグのほか、始点と終点を1回ずつクリックしても描ける
export const useLineTools = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let draft: Draft | null = null

    const isActive = () => isLineTool(useCanvasStore.getState().selectedTool)
    const connectionAt = (e: Event, point: Point2D) =>
      isMetaOrCtrlHeld(e) ? null : findConnection(canvas, point)

    const discard = () => {
      const line = draft?.line
      draft = null
      setCustomAction(canvas, false)
      showConnection(canvas, null)
      showSnapGuides(canvas, null)
      if (line) canvas.remove(line)
    }

    const update = (e: Event) => {
      if (!draft) return
      const pointer = canvas.getPointer(e)
      pullLineEnd(canvas, draft.line, {
        which: 'end',
        fixed: draft.start,
        e: e as MouseEvent,
        pointer,
      })
      draft.released = pointer
      canvas.requestRenderAll()
    }

    const handleDown = (event: CanvasEvent) => {
      if (!isActive() || !isPrimaryDown(event)) return
      if (draft) {
        update(event.e)
        return
      }
      const { selectedTool: tool } = useCanvasStore.getState()
      if (!isLineTool(tool)) return
      const pressed = canvas.getPointer(event.e)
      const from = connectionAt(event.e, toDrawPoint(pressed))
      const snap = createPointSnapper(canvas)
      const point = from ? toDrawPoint(pressed) : snap(event.e, pressed).point
      const line = createLinear(tool, point, point, getDrawStyle())
      const start = { point, connection: from, under: from?.target ?? null, snap }
      draft = { line, pressed, start, released: pressed, isWaitingEnd: false }
      setCustomAction(canvas, true)
      addDraft(canvas, line)
      showConnection(canvas, from)
    }

    const handleMove = (event: CanvasEvent) => {
      if (draft) update(event.e)
      else if (isActive()) {
        const point = toDrawPoint(canvas.getPointer(event.e))
        showConnection(canvas, connectionAt(event.e, point))
      }
    }

    const handleUp = () => {
      if (!draft || isActionCancelled(canvas)) return
      const { line, pressed, released } = draft
      if (isClickDistance(canvas, pressed, released)) {
        // 同じ場所を2回クリックしたら、描くのをやめる
        if (draft.isWaitingEnd) discard()
        else draft.isWaitingEnd = true
        return
      }
      draft = null
      setCustomAction(canvas, false)
      showConnection(canvas, null)
      releaseDraft(line)
      finishTool()
      useCanvasStore.getState().insertObjects([line])
    }

    const handleOut = (event: CanvasEvent) => {
      if (!event.target && !draft) showConnection(canvas, null)
    }

    const unlisten = listen(canvas, {
      'mouse:down': handleDown,
      'mouse:move': handleMove,
      'mouse:up': handleUp,
      'mouse:out': handleOut,
      [ACTION_CANCEL_EVENT]: discard,
    })
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      if (state.selectedTool !== previous.selectedTool && !draft) showConnection(canvas, null)
    })
    return () => {
      discard()
      unlisten()
      unsubscribe()
    }
  }, [canvas])
}
