import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'

const STEP = 15

// Shift か ⌘ を押しながら回すと、15度刻みにそろえる
export const useRotationSnap = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleRotating = ({ e, target }: CanvasEvent) => {
      const { shiftKey, metaKey } = e as MouseEvent
      if (target && (shiftKey || metaKey)) {
        target.angle = Math.round((target.angle ?? 0) / STEP) * STEP
      }
    }
    return listen(canvas, { 'object:rotating': handleRotating })
  }, [canvas])
}
