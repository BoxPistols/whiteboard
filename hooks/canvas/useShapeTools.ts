import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import { addDraft, releaseDraft } from '@/lib/editor/drafts'
import {
  finishTool,
  getDrawPoint,
  getDrawStyle,
  isClickDistance,
  isPrimaryDown,
} from '@/lib/editor/drawing'
import {
  boxFromClick,
  boxFromDrag,
  createBoxShape,
  isBoxTool,
  setShapeBox,
  type BoxTool,
} from '@/lib/editor/shapeFactory'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor } from '@/lib/text/writing'

interface Draft {
  tool: BoxTool
  start: Point2D
  obj: fabric.Object | null
}

// 四角・円・ひし形・三角・付箋・フレームを描く。
// ドラッグなら描いた大きさで、クリックだけなら使いやすい大きさで置く
export const useShapeTools = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let draft: Draft | null = null

    const boxOf = (current: Draft, e: Event) => {
      const { shiftKey, altKey } = e as MouseEvent
      const options = { isSquare: shiftKey || current.tool === 'sticky', isCentered: altKey }
      return boxFromDrag(current.start, getDrawPoint(canvas, e), options)
    }

    const discard = () => {
      const obj = draft?.obj
      draft = null
      setCustomAction(canvas, false)
      if (obj) canvas.remove(obj)
    }

    const handleDown = (event: CanvasEvent) => {
      const { selectedTool, componentEdit } = useCanvasStore.getState()
      if (!isBoxTool(selectedTool) || !isPrimaryDown(event)) return
      // 道具を固定したまま、書いている付箋の中を押したときは、重ねて置かずに書き続ける
      if (getActiveEditor(canvas)) return
      // 部品の中にはフレームを置けないため、ふつうの四角にする
      const tool = componentEdit && selectedTool === 'frame' ? 'rectangle' : selectedTool
      draft = { tool, start: getDrawPoint(canvas, event.e), obj: null }
      setCustomAction(canvas, true)
    }

    const handleMove = (event: CanvasEvent) => {
      if (!draft) return
      if (!draft.obj) {
        if (isClickDistance(canvas, draft.start, getDrawPoint(canvas, event.e))) return
        draft.obj = createBoxShape(draft.tool, boxOf(draft, event.e), getDrawStyle())
        addDraft(canvas, draft.obj)
        // 囲もうとしている要素が見えるよう、フレームは奥に表示する
        if (draft.tool === 'frame') canvas.sendToBack(draft.obj)
      }
      setShapeBox(draft.obj, boxOf(draft, event.e))
      canvas.requestRenderAll()
    }

    const handleUp = () => {
      if (!draft || isActionCancelled(canvas)) return
      const { tool, start } = draft
      const obj = draft.obj ?? createBoxShape(tool, boxFromClick(tool, start), getDrawStyle())
      draft = null
      setCustomAction(canvas, false)
      releaseDraft(obj)
      const { addFrame, insertObjects } = useCanvasStore.getState()
      finishTool()
      if (tool === 'frame') addFrame(obj)
      else insertObjects([obj])
      // 付箋は、置いたらすぐ書き始められるようにする
      if (tool === 'sticky') startTextEditing(canvas, obj)
    }

    const unlisten = listen(canvas, {
      'mouse:down': handleDown,
      'mouse:move': handleMove,
      'mouse:up': handleUp,
      [ACTION_CANCEL_EVENT]: discard,
    })
    return () => {
      discard()
      unlisten()
    }
  }, [canvas])
}
