import { useEffect, useState } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { isContentOutOfView } from '@/lib/canvas/viewport'

const CHECK_DELAY_MS = 200

// 画面の動きが落ち着いた時点で、置いたものが1つも見えなくなっているか
export const useIsContentOutOfView = (canvas: fabric.Canvas | null): boolean => {
  const [isOut, setIsOut] = useState(false)

  useEffect(() => {
    if (!canvas) return
    let timer: ReturnType<typeof setTimeout>
    const handleRender = (event: CanvasEvent) => {
      if (!isScreenRender(canvas, event)) return
      clearTimeout(timer)
      timer = setTimeout(() => setIsOut(isContentOutOfView(canvas)), CHECK_DELAY_MS)
    }
    const unlisten = listen(canvas, { 'after:render': handleRender })
    return () => {
      clearTimeout(timer)
      unlisten()
    }
  }, [canvas])

  return isOut
}
