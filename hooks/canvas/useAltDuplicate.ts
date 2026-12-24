import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { useCanvasStore } from '@/lib/store'

// Alt を押しながらドラッグすると、元の位置に写しを残す（1回のドラッグにつき1度だけ）
export const useAltDuplicate = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let isDone = false
    const reset = () => {
      isDone = false
    }
    const handleMoving = ({ e, target, transform }: CanvasEvent) => {
      if (isDone || !target || !transform || !(e as MouseEvent).altKey) return
      isDone = true
      const { left = 0, top = 0 } = transform.original as { left?: number; top?: number }
      const moved = { x: (target.left ?? 0) - left, y: (target.top ?? 0) - top }
      void useCanvasStore.getState().leaveCopies(moved)
    }
    const handleCancel = () => {
      if (isDone) useCanvasStore.getState().takeBackCopies()
      reset()
    }
    return listen(canvas, {
      'before:transform': reset,
      'object:moving': handleMoving,
      'mouse:up': reset,
      [ACTION_CANCEL_EVENT]: handleCancel,
    })
  }, [canvas])
}
