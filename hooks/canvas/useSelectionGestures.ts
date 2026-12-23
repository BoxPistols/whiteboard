import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { isActionCancelled } from '@/lib/canvas/pointerAction'
import { isCommandPressed } from '@/lib/dom/platform'
import { isClickDistance, isPrimaryDown } from '@/lib/editor/drawing'
import { openTarget } from '@/lib/editor/openTarget'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'

// クリックでの選び方の補助。
// ⌘+ドラッグは要素の上からでも範囲選択、⌘+クリックはグループの中の要素を直接選ぶ。
// 複数選択の中の1つをクリックしたら、それだけを選び直す
export const useSelectionGestures = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let start: Point2D | null = null
    let isDeep = false
    let wasMultiple = false

    const handleDownBefore = (event: CanvasEvent) => {
      start = null
      if (useCanvasStore.getState().selectedTool !== 'select' || !isPrimaryDown(event)) return
      start = canvas.getPointer(event.e)
      wasMultiple = event.target?.type === 'activeSelection'
      isDeep = isCommandPressed(event.e) && !(event.e as MouseEvent).shiftKey
      if (isDeep) internalsOf(canvas)._target = null
    }

    const handleUp = (event: CanvasEvent) => {
      const from = start
      start = null
      if (!from || isActionCancelled(canvas)) return
      // 動かしてから元の位置の近くへ戻して離したときは、クリックとして扱わない
      if (internalsOf(canvas)._currentTransform?.actionPerformed) return
      const point = canvas.getPointer(event.e)
      if (!isClickDistance(canvas, from, point)) return
      if (isDeep) {
        const target = canvas.findTarget(event.e, true) as fabric.Object | undefined
        if (target?.type === 'group' && target.data?.type !== 'instance') {
          openTarget(canvas, target, point)
        } else if (target?.selectable) canvas.setActiveObject(target, event.e)
      } else if (
        wasMultiple &&
        !(event.e as MouseEvent).shiftKey &&
        canvas.getActiveObject()?.type === 'activeSelection'
      ) {
        const target = canvas.findTarget(event.e, true) as fabric.Object | undefined
        if (target?.selectable) canvas.setActiveObject(target, event.e)
        else canvas.discardActiveObject(event.e)
      } else return
      canvas.requestRenderAll()
    }

    return listen(canvas, { 'mouse:down:before': handleDownBefore, 'mouse:up': handleUp })
  }, [canvas])
}
