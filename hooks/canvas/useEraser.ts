import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { objectUnder } from '@/lib/canvas/hitTest'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import { setFaded } from '@/lib/canvas/renderHooks'
import { isPrimaryDown } from '@/lib/editor/drawing'
import { isFrame } from '@/lib/frames/frames'
import type { Point2D } from '@/lib/geometry/linear'
import { markDirty } from '@/lib/label/shapeLabel'
import { useCanvasStore } from '@/lib/store'

// 速く動かしても取りこぼさないよう、通り道をこの間隔で調べる（画面上の px）
const STEP_PX = 4

// 消しゴム。なぞった要素を薄く見せ、離したときにまとめて消す（1回の操作で元に戻せる）
export const useEraser = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const marked = new Set<fabric.Object>()
    let last: Point2D | null = null

    const mark = (point: Point2D) => {
      const obj = objectUnder(canvas, point, (o) => !marked.has(o) && !isFrame(o) && !!o.selectable)
      if (!obj) return
      marked.add(obj)
      setFaded(obj, true)
      markDirty(obj)
      canvas.requestRenderAll()
    }

    const clear = () => {
      last = null
      setCustomAction(canvas, false)
      marked.forEach((obj) => {
        setFaded(obj, false)
        markDirty(obj)
      })
      marked.clear()
      canvas.requestRenderAll()
    }

    const handleDown = (event: CanvasEvent) => {
      if (useCanvasStore.getState().selectedTool !== 'eraser' || !isPrimaryDown(event)) return
      last = canvas.getPointer(event.e)
      setCustomAction(canvas, true)
      mark(last)
    }

    const handleMove = (event: CanvasEvent) => {
      if (!last) return
      const from = last
      const to = canvas.getPointer(event.e)
      const distance = Math.hypot(to.x - from.x, to.y - from.y) * canvas.getZoom()
      const steps = Math.max(1, Math.ceil(distance / STEP_PX))
      for (let i = 1; i <= steps; i += 1) {
        mark({
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        })
      }
      last = to
    }

    const handleUp = () => {
      if (!last) return
      const ids = new Set([...marked].flatMap((o) => o.data?.id ?? []))
      const isDone = !isActionCancelled(canvas) && ids.size > 0
      clear()
      if (!isDone) return
      const { layers, removeLayers } = useCanvasStore.getState()
      removeLayers(layers.filter((l) => ids.has(l.objectId)).map((l) => l.id))
    }

    const unlisten = listen(canvas, {
      'mouse:down': handleDown,
      'mouse:move': handleMove,
      'mouse:up': handleUp,
      [ACTION_CANCEL_EVENT]: clear,
    })
    return () => {
      clear()
      unlisten()
    }
  }, [canvas])
}
