import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import {
  applyConnections,
  findConnection,
  settleConnections,
  showConnection,
  type Connection,
} from '@/lib/connectors/connecting'
import { stretchLine } from '@/lib/connectors/elbowConnector'
import { isMetaOrCtrlHeld } from '@/lib/dom/platform'
import { addDraft, releaseDraft } from '@/lib/editor/drafts'
import {
  finishTool,
  getDrawStyle,
  isClickDistance,
  isPrimaryDown,
  toDrawPoint,
} from '@/lib/editor/drawing'
import {
  createPointSnapper,
  getLineEnd,
  snapLineEnd,
  type PointSnapper,
} from '@/lib/editor/pointSnap'
import { createLinear, isLineTool } from '@/lib/editor/shapeFactory'
import { showSnapGuides } from '@/lib/editor/snapGuides'
import { boxOfPoints } from '@/lib/geometry/absolute'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'

interface Draft {
  line: fabric.Path
  pressed: Point2D
  start: Point2D
  snap: PointSnapper
  // 描き始めた所にあった、つながる相手
  from: Connection | null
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
      const { line, start, from, snap } = draft
      const pointer = canvas.getPointer(e)
      const end = getLineEnd(e as MouseEvent, start, pointer)
      const found = findConnection(canvas, end, line)
      const settled = settleConnections({ start: from, end: found })
      const to = isMetaOrCtrlHeld(e) ? null : settled.end
      applyConnections(line, { start: settled.start, end: to })
      const isWithin = !!from && found?.target === from.target
      const free = to
        ? null
        : snapLineEnd(canvas, snap, { e: e as MouseEvent, fixed: start, end, isWithin })
      const point = free?.point ?? end
      stretchLine(line, start, point)
      showSnapGuides(canvas, free && { lines: free.guidesFor(boxOfPoints([start, point])) })
      draft.released = pointer
      showConnection(canvas, to)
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
      const start = from ? toDrawPoint(pressed) : snap(event.e, pressed).point
      const line = createLinear(tool, start, start, getDrawStyle())
      draft = { line, pressed, start, snap, from, released: pressed, isWaitingEnd: false }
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
