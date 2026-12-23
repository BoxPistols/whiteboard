import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { isPointerActionActive } from '@/lib/canvas/pointerAction'
import { findWritingPlace, getTextMargin } from '@/lib/editor/writingPlace'
import { useCanvasStore } from '@/lib/store'
import { getActiveEditor } from '@/lib/text/writing'

const setHovered = (id: string | null) => {
  const { hoveredObjectId, setHoveredObjectId } = useCanvasStore.getState()
  if (id !== hoveredObjectId) setHoveredObjectId(id)
}

// 文字の道具では、押すと書き足せる文字や図形を枠で示す（新しい文字を置く所では、何も出ない）
export const useWritingHover = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleMove = ({ e }: CanvasEvent) => {
      if (useCanvasStore.getState().selectedTool !== 'text' || 'touches' in e) return
      const isBusy = isPointerActionActive(canvas) || !!getActiveEditor(canvas)
      const place = isBusy ? null : findWritingPlace(canvas, canvas.getPointer(e), getTextMargin(e))
      setHovered(place && (place.node.data?.id ?? place.owner.data?.id ?? null))
    }
    const unlisten = listen(canvas, { 'mouse:move': handleMove })
    const unsubscribe = useCanvasStore.subscribe(({ selectedTool }, previous) => {
      if (previous.selectedTool === 'text' && selectedTool !== 'text') setHovered(null)
    })
    return () => {
      unlisten()
      unsubscribe()
    }
  }, [canvas])
}
