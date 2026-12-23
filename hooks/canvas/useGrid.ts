import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { internalsOf } from '@/lib/canvas/internals'
import { drawGrid } from '@/lib/editor/gridPainter'
import { useCanvasStore } from '@/lib/store'

// 背景と要素のあいだにグリッドを描く。書き出す画像には含めない
export const useGrid = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const internals = internalsOf(canvas)
    const renderBackground = internals._renderBackground
    internals._renderBackground = function (ctx) {
      renderBackground.call(this, ctx)
      const { gridEnabled, gridSize, gridColor, gridOpacity } = useCanvasStore.getState()
      if (gridEnabled && ctx === canvas.getContext()) {
        drawGrid(canvas, ctx, { size: gridSize, color: gridColor, opacity: gridOpacity })
      }
    }
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      const isChanged =
        state.gridEnabled !== previous.gridEnabled ||
        state.gridSize !== previous.gridSize ||
        state.gridColor !== previous.gridColor ||
        state.gridOpacity !== previous.gridOpacity
      if (isChanged) canvas.requestRenderAll()
    })
    canvas.requestRenderAll()
    return () => {
      internals._renderBackground = renderBackground
      unsubscribe()
    }
  }, [canvas])
}
