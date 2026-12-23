import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isEdgePanning } from '@/lib/canvas/edgePan'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { isMetaOrCtrlHeld } from '@/lib/dom/platform'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { showSnapGuides } from '@/lib/editor/snapGuides'
import { createSnapTargets } from '@/lib/editor/snapTargets'
import { getFollowers } from '@/lib/frames/followers'
import { getSceneBox, type SceneBox } from '@/lib/geometry/absolute'
import { isLinearObject } from '@/lib/geometry/linear'
import { computeSnap, SNAP_THRESHOLD_PX } from '@/lib/snapping'
import { computeSpacingSnap } from '@/lib/spacingSnap'
import { useCanvasStore } from '@/lib/store'

// ドラッグ中の位置を整える。ほかの要素との整列・等間隔に吸い付き、案内の線を出す。
// Shift で縦横どちらかに固定、⌘/Ctrl で吸着なし。グリッドへの吸着がオンのときは格子に合わせる
export const useMoveSnapping = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    // そろえる相手。一緒に動かないものだけを選ぶ
    let getBoxes: (() => SceneBox[]) | null = null

    const clear = () => {
      getBoxes = null
    }

    const handleStart = ({ transform }: CanvasEvent) => {
      clear()
      if (transform?.action !== 'drag' || isLinearObject(transform.target)) return
      const moving = selectedObjectsOf(transform.target)
      const followers = getFollowers(canvas, useCanvasStore.getState().layers, moving)
      getBoxes = createSnapTargets(canvas, [transform.target, ...moving, ...followers])
    }

    const snapToObjects = (
      target: fabric.Object,
      boxes: SceneBox[],
      isLockedX: boolean,
      isLockedY: boolean
    ) => {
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
      showSnapGuides(canvas, {
        lines,
        gaps: [...(gapX?.guides ?? []), ...(gapY?.guides ?? [])],
      })
    }

    const handleMoving = ({ e, target, transform }: CanvasEvent) => {
      if (!target || !transform) return
      const { shiftKey } = e as MouseEvent
      const { left = 0, top = 0 } = transform.original as { left?: number; top?: number }
      const dx = Math.abs((target.left ?? 0) - left)
      const dy = Math.abs((target.top ?? 0) - top)
      const isLockedX = shiftKey && dx < dy
      const isLockedY = shiftKey && dx >= dy
      if (isLockedX) target.set({ left })
      if (isLockedY) target.set({ top })
      showSnapGuides(canvas, null)
      const { gridSnapEnabled, gridSize } = useCanvasStore.getState()
      if (gridSnapEnabled && gridSize > 0) {
        const toGrid = (v: number) => Math.round(v / gridSize) * gridSize
        target.set({
          left: isLockedX ? left : toGrid(target.left ?? 0),
          top: isLockedY ? top : toGrid(target.top ?? 0),
        })
      } else if (!isMetaOrCtrlHeld(e) && getBoxes && !isEdgePanning(canvas)) {
        snapToObjects(target, getBoxes(), isLockedX, isLockedY)
      }
      target.setCoords()
    }

    return listen(canvas, {
      'before:transform': handleStart,
      'object:moving': handleMoving,
      'mouse:up': clear,
      [ACTION_CANCEL_EVENT]: clear,
    })
  }, [canvas])
}
