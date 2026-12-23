import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isEdgePanning } from '@/lib/canvas/edgePan'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { getVisibleBox } from '@/lib/canvas/viewport'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { drawSnapGuides } from '@/lib/editor/snapGuides'
import { getFollowers } from '@/lib/frames/frames'
import { boxesOverlap, getSceneBox, type SceneBox } from '@/lib/geometry/absolute'
import { isLinearObject } from '@/lib/geometry/linear'
import { isInOpenGroup } from '@/lib/groups/groupEditing'
import { computeSnap, SNAP_THRESHOLD_PX, type SnapGuide } from '@/lib/snapping'
import { computeSpacingSnap, type SpacingGuide } from '@/lib/spacingSnap'
import { useCanvasStore } from '@/lib/store'

interface Guides {
  lines: SnapGuide[]
  gaps: SpacingGuide[]
}

const NO_GUIDES: Guides = { lines: [], gaps: [] }

// 位置をそろえる相手の候補。一緒に動かないものだけを選ぶ
const collectBoxes = (canvas: fabric.Canvas, target: fabric.Object): SceneBox[] => {
  const moving = selectedObjectsOf(target)
  const skip = new Set([
    target,
    ...moving,
    ...getFollowers(canvas, useCanvasStore.getState().layers, moving),
  ])
  return canvas
    .getObjects()
    .filter(
      (o) =>
        !skip.has(o) &&
        o.visible !== false &&
        !o.excludeFromExport &&
        !isLinearObject(o) &&
        isInOpenGroup(canvas, o)
    )
    .map(getSceneBox)
}

// ドラッグ中の位置を整える。ほかの要素との整列・等間隔に吸い付き、案内の線を出す。
// Shift で縦横どちらかに固定、⌘/Ctrl で吸着なし。グリッドへの吸着がオンのときは格子に合わせる
export const useMoveSnapping = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let candidates: SceneBox[] = []
    // 候補のうち、画面に見えているもの。view は、それを選んだときの画面の位置
    let boxes: SceneBox[] = []
    let view = ''
    let guides = NO_GUIDES

    // 引いている途中に画面が動いたら、見えるようになった要素にもそろえる
    const updateBoxes = () => {
      const current = canvas.viewportTransform?.join() ?? ''
      if (current === view) return
      view = current
      const visible = getVisibleBox(canvas)
      boxes = candidates.filter((box) => boxesOverlap(box, visible))
    }

    const clear = () => {
      candidates = []
      boxes = []
      if (guides === NO_GUIDES) return
      guides = NO_GUIDES
      canvas.requestRenderAll()
    }

    const handleStart = ({ transform }: CanvasEvent) => {
      candidates =
        transform?.action === 'drag' && !isLinearObject(transform.target)
          ? collectBoxes(canvas, transform.target)
          : []
      view = ''
    }

    const snapToObjects = (target: fabric.Object, isLockedX: boolean, isLockedY: boolean) => {
      const threshold = SNAP_THRESHOLD_PX / canvas.getZoom()
      const box = getSceneBox(target)
      const edge = computeSnap(box, boxes, threshold)
      const lines = edge.guides.filter((g) => (g.orientation === 'v' ? !isLockedX : !isLockedY))
      const hasX = lines.some((g) => g.orientation === 'v')
      const hasY = lines.some((g) => g.orientation === 'h')
      const gapX = isLockedX || hasX ? null : computeSpacingSnap(box, boxes, 'h', threshold)
      const gapY = isLockedY || hasY ? null : computeSpacingSnap(box, boxes, 'v', threshold)
      target.set({
        left: (target.left ?? 0) + (hasX ? edge.dx : (gapX?.delta ?? 0)),
        top: (target.top ?? 0) + (hasY ? edge.dy : (gapY?.delta ?? 0)),
      })
      guides = { lines, gaps: [...(gapX?.guides ?? []), ...(gapY?.guides ?? [])] }
    }

    const handleMoving = ({ e, target, transform }: CanvasEvent) => {
      if (!target || !transform) return
      const { shiftKey, metaKey, ctrlKey } = e as MouseEvent
      const { left = 0, top = 0 } = transform.original as { left?: number; top?: number }
      const dx = Math.abs((target.left ?? 0) - left)
      const dy = Math.abs((target.top ?? 0) - top)
      const isLockedX = shiftKey && dx < dy
      const isLockedY = shiftKey && dx >= dy
      if (isLockedX) target.set({ left })
      if (isLockedY) target.set({ top })
      guides = NO_GUIDES
      updateBoxes()
      const { gridSnapEnabled, gridSize } = useCanvasStore.getState()
      if (gridSnapEnabled && gridSize > 0) {
        const toGrid = (v: number) => Math.round(v / gridSize) * gridSize
        target.set({
          left: isLockedX ? left : toGrid(target.left ?? 0),
          top: isLockedY ? top : toGrid(target.top ?? 0),
        })
      } else if (!metaKey && !ctrlKey && boxes.length > 0 && !isEdgePanning(canvas)) {
        snapToObjects(target, isLockedX, isLockedY)
      }
      target.setCoords()
    }

    const handleAfterRender = (event: CanvasEvent) => {
      if (guides !== NO_GUIDES && isScreenRender(canvas, event)) {
        drawSnapGuides(canvas, guides.lines, guides.gaps)
      }
    }

    return listen(canvas, {
      'before:transform': handleStart,
      'object:moving': handleMoving,
      'mouse:up': clear,
      [ACTION_CANCEL_EVENT]: clear,
      'after:render': handleAfterRender,
    })
  }, [canvas])
}
