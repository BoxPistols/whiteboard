import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { boxToScreen, toScreen } from '@/lib/canvas/viewport'
import { editScopeOf } from '@/lib/components/editScope'
import { frameLayerAt, getLayerTree } from '@/lib/editor/layerTree'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { SELECTION_COLOR } from '@/lib/editor/uiColors'
import { findDropLines } from '@/lib/frames/boardLayout'
import { drawFrameTitles } from '@/lib/frames/frameTitle'
import { getFollowers, isFrame, settledParentIdFor } from '@/lib/frames/frames'
import { getSceneBox } from '@/lib/geometry/absolute'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'

const DROP_LINE_WIDTH = 2

interface Follower {
  obj: fabric.Object
  start: Point2D
}

const placeFollowers = (followers: Follower[], dx: number, dy: number): void =>
  followers.forEach(({ obj, start }) => {
    obj.set({ left: start.x + dx, top: start.y + dy })
    obj.setCoords()
  })

// いま離したら中に入るフレーム
const findDropFrame = (canvas: fabric.Canvas, moving: fabric.Object[]): fabric.Object | null => {
  const { layers, openGroupIds, componentEdit } = useCanvasStore.getState()
  const [first] = moving.filter((o) => !isFrame(o))
  if (!first || openGroupIds.length > 0) return null
  const parentId = settledParentIdFor(canvas, layers, first, editScopeOf(componentEdit))
  const layer = frameLayerAt(getLayerTree(layers), parentId)
  return canvas.getObjects().find((o) => !!layer && o.data?.id === layer.objectId) ?? null
}

// フレームの操作。動かすと中身も付いてきて、要素を重ねて離すと中に入る
export const useFrames = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let followers: Follower[] = []
    let dropFrame: fabric.Object | null = null
    let dropLines: [Point2D, Point2D][] = []

    const setDropFrame = (frame: fabric.Object | null, moving: fabric.Object[] = []) => {
      dropFrame = frame
      dropLines = frame
        ? findDropLines(canvas, useCanvasStore.getState().layers, frame, moving)
        : []
      // フレームより奥にある要素は、中に入れようとしている間だけ手前に描く（隠れて見えなくなるため）
      const objects = canvas.getObjects()
      const isBehind = !!frame && moving.some((o) => objects.indexOf(o) < objects.indexOf(frame))
      canvas.preserveObjectStacking = !isBehind
    }

    const handleStart = ({ transform }: CanvasEvent) => {
      followers = []
      setDropFrame(null)
      if (!transform || transform.action !== 'drag') return
      const { layers } = useCanvasStore.getState()
      followers = getFollowers(canvas, layers, selectedObjectsOf(transform.target)).map((obj) => ({
        obj,
        start: { x: obj.left ?? 0, y: obj.top ?? 0 },
      }))
    }

    const handleMoving = ({ target, transform }: CanvasEvent) => {
      if (!target || !transform) return
      const { left = 0, top = 0 } = transform.original as { left?: number; top?: number }
      placeFollowers(followers, (target.left ?? 0) - left, (target.top ?? 0) - top)
      const moving = selectedObjectsOf(target)
      setDropFrame(findDropFrame(canvas, moving), moving)
    }

    const finish = () => {
      followers = []
      setDropFrame(null)
    }

    const handleModified = ({ target, transform }: CanvasEvent) => {
      finish()
      const { settleFrames, isUndoRedoAction } = useCanvasStore.getState()
      if (isUndoRedoAction) return
      settleFrames(target && transform?.action === 'drag' ? selectedObjectsOf(target) : [])
    }

    const handleAfterRender = (event: CanvasEvent) => {
      if (!isScreenRender(canvas, event)) return
      const ctx = canvas.getContext()
      drawFrameTitles(canvas, ctx)
      if (!dropFrame) return
      const { left, top, width, height } = boxToScreen(canvas, getSceneBox(dropFrame))
      ctx.save()
      ctx.strokeStyle = SELECTION_COLOR
      ctx.lineWidth = DROP_LINE_WIDTH
      ctx.strokeRect(left, top, width, height)
      ctx.beginPath()
      dropLines.forEach((line) => {
        const [from, to] = line.map((p) => toScreen(canvas, p))
        ctx.moveTo(from.x, from.y)
        ctx.lineTo(to.x, to.y)
      })
      ctx.stroke()
      ctx.restore()
    }

    return listen(canvas, {
      'before:transform': handleStart,
      'object:moving': handleMoving,
      'object:modified': handleModified,
      [ACTION_CANCEL_EVENT]: finish,
      'after:render': handleAfterRender,
    })
  }, [canvas])
}
