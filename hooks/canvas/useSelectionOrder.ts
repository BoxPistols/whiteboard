import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { updateSelectionOrder } from '@/lib/editor/selectionOrder'

// 選んだ順番を控える（矢印でつなぐときの向きに使う）
export const useSelectionOrder = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    // 選び直すときは、いったんすべて外してから選ばれることがある。その間の「無し」は数えない
    const update = () => queueMicrotask(() => updateSelectionOrder(canvas))
    return listen(canvas, {
      'selection:created': update,
      'selection:updated': update,
      'selection:cleared': update,
    })
  }, [canvas])
}
