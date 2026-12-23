import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { drawSnapGuides, showSnapGuides } from '@/lib/editor/snapGuides'

// 描く・動かす・大きさを変える間に出した、そろえる位置の案内を描き、離したら消す
export const useSnapGuides = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const hide = () => showSnapGuides(canvas, null)
    return listen(canvas, {
      'after:render': (event: CanvasEvent) => {
        if (isScreenRender(canvas, event)) drawSnapGuides(canvas)
      },
      'mouse:up': hide,
      [ACTION_CANCEL_EVENT]: hide,
    })
  }, [canvas])
}
