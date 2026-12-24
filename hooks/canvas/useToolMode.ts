import { useEffect } from 'react'
import { fabric } from 'fabric'
import type { Tool } from '@/types'
import { cancelPointerAction, isPointerActionActive } from '@/lib/canvas/pointerAction'
import { getBoardColor, toneOf } from '@/lib/editor/boardTone'
import { penStyle } from '@/lib/editor/drawStyle'
import { inkOnBoard } from '@/lib/editor/themeColors'
import { useCanvasStore } from '@/lib/store'

const CURSORS: Partial<Record<Tool, string>> = {
  select: 'default',
  hand: 'grab',
  text: 'text',
  eraser: 'cell',
}
const DRAW_CURSOR = 'crosshair'

const cursorFor = (tool: Tool): string => CURSORS[tool] ?? DRAW_CURSOR

const updateBrush = (canvas: fabric.Canvas): void => {
  const state = useCanvasStore.getState()
  const background = getBoardColor(state)
  const { ink, strokeWidth } = penStyle(state.styleDefaults, toneOf(background))
  const brush = canvas.freeDrawingBrush ?? new fabric.PencilBrush(canvas)
  brush.color = inkOnBoard(ink, background)
  brush.width = Math.max(1, strokeWidth)
  canvas.freeDrawingBrush = brush
}

// 選んだツールに合わせて、ボードの受け付け方を切り替える。
// 描くツールの間は既存の要素をつかまない（上に描くと、下の要素まで動くのを防ぐ）
export const useToolMode = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return

    const applyTool = () => {
      const { selectedTool: tool } = useCanvasStore.getState()
      const isSelecting = tool === 'select'
      canvas.skipTargetFind = !isSelecting
      canvas.selection = isSelecting
      canvas.isDrawingMode = tool === 'pencil'
      canvas.defaultCursor = cursorFor(tool)
      canvas.freeDrawingCursor = DRAW_CURSOR
      canvas.setCursor(cursorFor(tool))
      if (tool === 'pencil') updateBrush(canvas)
      if (!isSelecting && tool !== 'hand' && canvas.getActiveObject()) {
        canvas.discardActiveObject()
        canvas.requestRenderAll()
      }
    }

    applyTool()
    return useCanvasStore.subscribe((state, previous) => {
      if (state.selectedTool !== previous.selectedTool) {
        if (isPointerActionActive(canvas)) cancelPointerAction(canvas)
        applyTool()
      } else if (
        state.selectedTool === 'pencil' &&
        (state.styleDefaults !== previous.styleDefaults ||
          getBoardColor(state) !== getBoardColor(previous))
      ) {
        updateBrush(canvas)
      }
    })
  }, [canvas])
}
