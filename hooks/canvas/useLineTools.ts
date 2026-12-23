import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import { findConnection, showConnection } from '@/lib/connectors/connecting'
import { setConnectorEnd } from '@/lib/connectors/connectors'
import { addDraft, releaseDraft } from '@/lib/editor/drafts'
import {
  finishTool,
  getDrawPoint,
  getDrawStyle,
  isClickDistance,
  isPrimaryDown,
} from '@/lib/editor/drawing'
import { createLinear, isLineTool } from '@/lib/editor/shapeFactory'
import { setLinearEndpoints, snapToAngle, type Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'

const ANGLE_STEP = 45

interface Draft {
  line: fabric.Path
  start: Point2D
  end: Point2D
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
    const connectionAt = (e: Event, point: Point2D) => {
      const { metaKey, ctrlKey } = e as MouseEvent
      return metaKey || ctrlKey ? null : findConnection(canvas, point, draft?.line)
    }

    const discard = () => {
      const line = draft?.line
      draft = null
      setCustomAction(canvas, false)
      showConnection(canvas, null)
      if (line) canvas.remove(line)
    }

    const update = (e: Event) => {
      if (!draft) return
      const { line, start } = draft
      const point = getDrawPoint(canvas, e)
      const end = (e as MouseEvent).shiftKey ? snapToAngle(start, point, ANGLE_STEP) : point
      const found = connectionAt(e, end)
      // 描き始めた図形の中にいる間は、終点をつながない
      const connection = found?.end.id === line.data?.connect?.start?.id ? null : found
      setConnectorEnd(line, 'end', connection?.end)
      setLinearEndpoints(line, start, end)
      draft.end = end
      showConnection(canvas, connection)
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
      const start = getDrawPoint(canvas, event.e)
      const connection = connectionAt(event.e, start)
      const line = createLinear(tool, start, start, getDrawStyle())
      setConnectorEnd(line, 'start', connection?.end)
      draft = { line, start, end: start, isWaitingEnd: false }
      setCustomAction(canvas, true)
      addDraft(canvas, line)
      showConnection(canvas, connection)
    }

    const handleMove = (event: CanvasEvent) => {
      if (draft) update(event.e)
      else if (isActive()) {
        const point = getDrawPoint(canvas, event.e)
        showConnection(canvas, connectionAt(event.e, point))
      }
    }

    const handleUp = () => {
      if (!draft || isActionCancelled(canvas)) return
      const { line, start, end } = draft
      if (isClickDistance(canvas, start, end)) {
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
