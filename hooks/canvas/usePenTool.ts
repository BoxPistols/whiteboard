import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { roundPenPath } from '@/lib/geometry/penPath'
import { useCanvasStore } from '@/lib/store'

const pathOf = (event: CanvasEvent) => (event as unknown as { path?: fabric.Path }).path

// ペンで描いた線を、ふつうの要素として登録する。続けて描けるよう、ツールは切り替えない
export const usePenTool = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleBeforeCreate = (event: CanvasEvent) => {
      const path = pathOf(event)
      if (path) roundPenPath(path)
    }
    const handleCreated = (event: CanvasEvent) => {
      const path = pathOf(event)
      if (!path) return
      const { theme, insertObjects } = useCanvasStore.getState()
      path.data = {
        id: crypto.randomUUID(),
        baseStroke: typeof path.stroke === 'string' ? path.stroke : undefined,
        baseTheme: theme,
      }
      insertObjects([path], { select: false })
    }
    return listen(canvas, {
      'before:path:created': handleBeforeCreate,
      'path:created': handleCreated,
    })
  }, [canvas])
}
