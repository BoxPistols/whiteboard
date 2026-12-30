import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT, isActionCancelled, setCustomAction } from '@/lib/canvas/pointerAction'
import { addDraft, releaseDraft } from '@/lib/editor/drafts'
import {
  getDrawStyle,
  isClickDistance,
  isPrimaryDown,
  placeDrawn,
  toDrawPoint,
} from '@/lib/editor/drawing'
import { placeBehindEnclosed } from '@/lib/editor/drawOrder'
import {
  awayFrom,
  createPointSnapper,
  snapSquare,
  squareCorner,
  type PointSnap,
  type PointSnapper,
} from '@/lib/editor/pointSnap'
import {
  boxFromClick,
  boxFromDrag,
  createBoxShape,
  isBoxTool,
  setShapeBox,
  type BoxTool,
} from '@/lib/editor/shapeFactory'
import { showSnapGuides } from '@/lib/editor/snapGuides'
import type { Point2D } from '@/lib/geometry/linear'
import { keepAligned } from '@/lib/snapping'
import { useCanvasStore } from '@/lib/store'
import { getActiveEditor } from '@/lib/text/writing'

interface Draft {
  tool: BoxTool
  pressed: Point2D
  // 押した位置を、近くの要素の辺にそろえた、描き始めの角
  start: PointSnap
  snap: PointSnapper
  obj: fabric.Object | null
}

// 四角・円・ひし形・三角・モザイク・付箋・フレームを描く。
// ドラッグなら描いた大きさで、クリックだけなら使いやすい大きさで置く
export const useShapeTools = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let draft: Draft | null = null

    // いまの範囲と、そろった位置の案内
    const measure = ({ tool, start, snap }: Draft, e: Event) => {
      const { shiftKey, altKey } = e as MouseEvent
      const options = { isSquare: shiftKey || tool === 'sticky', isCentered: altKey }
      const pointer = canvas.getPointer(e)
      const corner = options.isSquare ? squareCorner(start.point, pointer) : pointer
      const end = snap(e, corner, awayFrom(canvas, start.point, corner))
      const point = options.isSquare ? snapSquare(start.point, corner, end) : end.point
      const box = boxFromDrag(start.point, point, options)
      return { box, lines: keepAligned([...start.guidesFor(box), ...end.guidesFor(box)], box) }
    }

    const discard = () => {
      const obj = draft?.obj
      draft = null
      setCustomAction(canvas, false)
      if (obj) canvas.remove(obj)
    }

    const handleDown = (event: CanvasEvent) => {
      const { selectedTool } = useCanvasStore.getState()
      if (!isBoxTool(selectedTool) || !isPrimaryDown(event)) return
      // 道具を固定したまま、書いている付箋の中を押したときは、重ねて置かずに書き続ける
      if (getActiveEditor(canvas)) return
      const pressed = canvas.getPointer(event.e)
      const snap = createPointSnapper(canvas)
      draft = { tool: selectedTool, pressed, start: snap(event.e, pressed), snap, obj: null }
      setCustomAction(canvas, true)
    }

    const handleMove = (event: CanvasEvent) => {
      if (!draft) return
      if (!draft.obj && isClickDistance(canvas, draft.pressed, canvas.getPointer(event.e))) return
      const { box, lines } = measure(draft, event.e)
      if (!draft.obj) {
        draft.obj = createBoxShape(draft.tool, box, getDrawStyle())
        addDraft(canvas, draft.obj)
        // 囲もうとしている要素が見えるよう、フレームは奥に表示する
        if (draft.tool === 'frame') canvas.sendToBack(draft.obj)
      }
      setShapeBox(draft.obj, box)
      // モザイクは、囲んだものを隠すために、手前に置いたままにする
      if (draft.tool !== 'frame' && draft.tool !== 'mosaic')
        placeBehindEnclosed(canvas, draft.obj, box)
      showSnapGuides(canvas, { lines })
      canvas.requestRenderAll()
    }

    const handleUp = () => {
      if (!draft || isActionCancelled(canvas)) return
      const { tool, pressed } = draft
      const obj =
        draft.obj ?? createBoxShape(tool, boxFromClick(tool, toDrawPoint(pressed)), getDrawStyle())
      draft = null
      setCustomAction(canvas, false)
      releaseDraft(obj)
      placeDrawn(canvas, obj)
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
