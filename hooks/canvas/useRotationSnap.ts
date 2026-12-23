import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { isMetaOrCtrlHeld } from '@/lib/dom/platform'

const STEP = 15

// Shift か ⌘/Ctrl を押しながら回すと、15度刻みにそろえる
export const useRotationSnap = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleRotating = ({ e, target, transform }: CanvasEvent) => {
      const isSnapping = (e as MouseEvent).shiftKey || isMetaOrCtrlHeld(e)
      if (!target || !transform || !isSnapping) return
      // 角度だけを変えると左上を軸に回るため、回転の中心を元の位置へ置き直す
      const { originX, originY } = transform
      const pivot = target.translateToOriginPoint(target.getCenterPoint(), originX, originY)
      target.angle = Math.round((target.angle ?? 0) / STEP) * STEP
      target.setPositionByOrigin(pivot, originX, originY)
    }
    return listen(canvas, { 'object:rotating': handleRotating })
  }, [canvas])
}
