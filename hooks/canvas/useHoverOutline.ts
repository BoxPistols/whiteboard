import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { clipOutside, strokePoints } from '@/lib/canvas/paint'
import { isPointerActionActive } from '@/lib/canvas/pointerAction'
import { toScreen } from '@/lib/canvas/viewport'
import { isInstance } from '@/lib/components/nodePaths'
import { getOutline, getOutlinePoints } from '@/lib/connectors/connectorGeometry'
import { getScenePoints } from '@/lib/connectors/connectors'
import { COMPONENT_COLOR, SELECTION_COLOR } from '@/lib/editor/uiColors'
import { roundCorners } from '@/lib/geometry/elbowPath'
import { isLinearObject } from '@/lib/geometry/linear'
import { getLineLabelCorners } from '@/lib/label/lineLabel'
import { useCanvasStore } from '@/lib/store'
import { findFabricObject } from '@/lib/storeHelpers'
import { getTextSession } from '@/lib/text/inlineEditor'

const LINE_WIDTH = 2

const draw = (canvas: fabric.Canvas, target: fabric.Object): void => {
  const isLinear = isLinearObject(target)
  const points = isLinear
    ? roundCorners(getScenePoints(target), target.data?.headScale)
    : getOutlinePoints(getOutline(target))
  const label = isLinear ? getLineLabelCorners(target).map((p) => toScreen(canvas, p)) : []
  const ctx = canvas.getContext()
  ctx.save()
  if (label.length > 0) clipOutside(ctx, label)
  ctx.strokeStyle = isInstance(target) ? COMPONENT_COLOR : SELECTION_COLOR
  ctx.lineWidth = LINE_WIDTH
  strokePoints(
    ctx,
    points.map((p) => toScreen(canvas, p)),
    !isLinear
  )
  ctx.restore()
}

// カーソルの下にあって、押すと選ばれる要素を枠で示す。レイヤー一覧で指している要素にも出す
export const useHoverOutline = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const setHovered = (id: string | null) => {
      const { hoveredObjectId, setHoveredObjectId } = useCanvasStore.getState()
      if (id !== hoveredObjectId) setHoveredObjectId(id)
    }

    const handleOver = ({ e, target }: CanvasEvent) => {
      const isTouch = 'touches' in e
      if (!isTouch && useCanvasStore.getState().selectedTool === 'select') {
        setHovered(target?.data?.id ?? null)
      }
    }

    const handleAfterRender = (event: CanvasEvent) => {
      const { hoveredObjectId: id } = useCanvasStore.getState()
      if (!id || !isScreenRender(canvas, event)) return
      if (isPointerActionActive(canvas) || getTextSession(canvas)) return
      const target = findFabricObject(canvas, id)
      if (target?.visible && !canvas.getActiveObjects().includes(target)) draw(canvas, target)
    }

    const unlisten = listen(canvas, {
      'mouse:over': handleOver,
      'mouse:out': () => setHovered(null),
      'after:render': handleAfterRender,
    })
    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      if (state.hoveredObjectId !== previous.hoveredObjectId) canvas.requestRenderAll()
    })
    return () => {
      unlisten()
      unsubscribe()
    }
  }, [canvas])
}
