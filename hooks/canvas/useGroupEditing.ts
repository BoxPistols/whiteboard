import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { boxToScreen } from '@/lib/canvas/viewport'
import { SELECTION_COLOR } from '@/lib/editor/uiColors'
import { getSceneBox, unionBoxes } from '@/lib/geometry/absolute'
import { getGroupMembers } from '@/lib/groups/groupEditing'
import { useCanvasStore } from '@/lib/store'
import { getActiveEditor } from '@/lib/text/writing'

const OUTLINE_MARGIN = 6
const OUTLINE_DASH = [4, 4]

// グループの中を編集している間の操作。外側をクリックしたら、グループを閉じて元の階層に戻る
export const useGroupEditing = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return

    const handleDownBefore = ({ e }: CanvasEvent) => {
      const store = useCanvasStore.getState()
      if (store.openGroupIds.length === 0 || store.selectedTool !== 'select') return
      // ここまで書き続けているなら、押したのは書いている文字
      if (getActiveEditor(canvas)) return
      let target = canvas.findTarget(e, false) as fabric.Object | undefined
      while (!target && useCanvasStore.getState().openGroupIds.length > 0) {
        store.exitGroup()
        target = canvas.findTarget(e, false) as fabric.Object | undefined
      }
      // 閉じた後の状態で、クリックした先の要素を選び直す
      internalsOf(canvas)._target = target ?? null
    }

    // どこまでがグループの中かが分かるように、中身を点線で囲む
    const handleAfterRender = (event: CanvasEvent) => {
      const members = getGroupMembers(canvas)
      if (members.length === 0 || !isScreenRender(canvas, event)) return
      const box = boxToScreen(canvas, unionBoxes(members.map(getSceneBox)))
      const ctx = canvas.getContext()
      ctx.save()
      ctx.strokeStyle = SELECTION_COLOR
      ctx.setLineDash(OUTLINE_DASH)
      ctx.strokeRect(
        box.left - OUTLINE_MARGIN,
        box.top - OUTLINE_MARGIN,
        box.width + OUTLINE_MARGIN * 2,
        box.height + OUTLINE_MARGIN * 2
      )
      ctx.restore()
    }

    return listen(canvas, {
      'mouse:down:before': handleDownBefore,
      'after:render': handleAfterRender,
    })
  }, [canvas])
}
