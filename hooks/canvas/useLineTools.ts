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
  // 描き始めた所にあった、つながる相手
  from: Connection | null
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
    const canConnect = ({ metaKey, ctrlKey }: MouseEvent) => !metaKey && !ctrlKey
    const connectionAt = (e: Event, point: Point2D) =>
      canConnect(e as MouseEvent) ? findConnection(canvas, point) : null

    const discard = () => {
      const line = draft?.line
      draft = null
      setCustomAction(canvas, false)
      showConnection(canvas, null)
      if (line) canvas.remove(line)
    }

    const update = (e: Event) => {
      if (!draft) return
      const { line, start, from } = draft
      const point = getDrawPoint(canvas, e)
      const end = (e as MouseEvent).shiftKey ? snapToAngle(start, point, ANGLE_STEP) : point
      const found = findConnection(canvas, end, line)
      const settled = settleConnections({ start: from, end: found })
      const to = canConnect(e as MouseEvent) ? settled.end : null
      applyConnections(line, { start: settled.start, end: to })
      setLinearEndpoints(line, start, end)
      draft.end = end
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
      const start = getDrawPoint(canvas, event.e)
      const from = connectionAt(event.e, start)
      const line = createLinear(tool, start, start, getDrawStyle())
      draft = { line, start, from, end: start, isWaitingEnd: false }
      setCustomAction(canvas, true)
      addDraft(canvas, line)
      showConnection(canvas, from)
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
