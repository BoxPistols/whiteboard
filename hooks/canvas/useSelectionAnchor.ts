import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { ACTION_CANCEL_EVENT, isPointerActionActive } from '@/lib/canvas/pointerAction'
import { boxToScreen } from '@/lib/canvas/viewport'
import type { SceneBox } from '@/lib/geometry/absolute'
import { getPaintedBox } from '@/lib/label/lineLabel'
import { useCanvasStore } from '@/lib/store'
import { getActiveTarget } from '@/lib/text/editingOwner'

const isSameBox = (a: SceneBox | null, b: SceneBox | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.left === b.left &&
    a.top === b.top &&
    a.width === b.width &&
    a.height === b.height)

// 選択中の要素が画面のどこに見えているかを伝える（選択のそばに操作バーを出すため）。
// 動かしている間と、何も選んでいないときは null
export const useSelectionAnchor = (
  canvas: fabric.Canvas | null,
  onChange: (box: SceneBox | null) => void
) => {
  useEffect(() => {
    if (!canvas) return
    let last: SceneBox | null = null
    const emit = (box: SceneBox | null) => {
      if (isSameBox(last, box)) return
      last = box
      onChange(box)
    }
    const update = (event: CanvasEvent) => {
      // 取り消しの途中で選択が空になっても、操作バーは出したままにする
      if (!isScreenRender(canvas, event) || useCanvasStore.getState().isUndoRedoAction) return
      const target = getActiveTarget(canvas)
      const isBusy = isPointerActionActive(canvas) || !!internalsOf(canvas)._currentTransform
      emit(target && !isBusy ? boxToScreen(canvas, getPaintedBox(target)) : null)
    }
    const refresh = () => canvas.requestRenderAll()
    const unlisten = listen(canvas, {
      'after:render': update,
      // つまんだだけで動かさなかったときも、離したら出し直す
      'mouse:up': refresh,
      [ACTION_CANCEL_EVENT]: refresh,
    })
    return () => {
      unlisten()
      emit(null)
    }
  }, [canvas, onChange])
}
