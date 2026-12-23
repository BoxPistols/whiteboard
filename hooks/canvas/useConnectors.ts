import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { drawConnection, showConnection } from '@/lib/connectors/connecting'
import { disconnect, isConnector, rerouteAll } from '@/lib/connectors/connectors'

// 図形につながった線を、図形の動きに合わせて引き直す。線だけを動かしたら、つながりを外す
export const useConnectors = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const hideHint = () => showConnection(canvas, null)
    const handleMoving = ({ target }: CanvasEvent) => {
      if (target && isConnector(target)) disconnect(target)
    }
    const handleAfterRender = (event: CanvasEvent) => {
      if (isScreenRender(canvas, event)) drawConnection(canvas, canvas.getContext())
    }
    return listen(canvas, {
      'before:render': () => {
        rerouteAll(canvas)
      },
      'after:render': handleAfterRender,
      'object:moving': handleMoving,
      'object:modified': hideHint,
      [ACTION_CANCEL_EVENT]: hideHint,
    })
  }, [canvas])
}
