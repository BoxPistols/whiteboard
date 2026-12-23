import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { useCanvasStore } from '@/lib/store'

// ペンで描いた線を、ふつうの要素として登録する。続けて描けるよう、ツールは切り替えない
export const usePenTool = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleCreated = (event: CanvasEvent) => {
      const { path } = event as unknown as { path?: fabric.Path }
      if (!path) return
      const { theme, insertObjects } = useCanvasStore.getState()
      path.data = {
        id: crypto.randomUUID(),
        baseStroke: typeof path.stroke === 'string' ? path.stroke : undefined,
        baseTheme: theme,
      }
      insertObjects([path], { select: false })
    }
    return listen(canvas, { 'path:created': handleCreated })
  }, [canvas])
}
