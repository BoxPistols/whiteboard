import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isScreenRender, listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { boxToScreen, toScreen } from '@/lib/canvas/viewport'
import { editScopeOf } from '@/lib/components/editScope'
import { isConnector } from '@/lib/connectors/connectors'
import { frameLayerAt, getLayerTree } from '@/lib/editor/layerTree'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { SELECTION_COLOR } from '@/lib/editor/uiColors'
import { findDropLine, markDrawn } from '@/lib/frames/boardLayout'
import { drawFrameTitles } from '@/lib/frames/frameTitle'
import { getFollowers } from '@/lib/frames/followers'
import { isFrame, settledParentIdFor } from '@/lib/frames/frames'
import { createCarrierLookup } from '@/lib/frames/marks'
import { getSceneBox } from '@/lib/geometry/absolute'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'

const DROP_LINE_WIDTH = 2

interface Follower {
  obj: fabric.Object
  start: Point2D
}

// Alt を押して複製すると、元の要素は残した側に移る（ID が入れ替わる）。その上の書き込みも、元の所に残す
const placeFollowers = (
  followers: Follower[],
  moving: fabric.Object[],
  dx: number,
  dy: number
): void => {
  const carrierOf = createCarrierLookup([...moving, ...followers.map(({ obj }) => obj)])
  const hasFrame = moving.some(isFrame)
  followers.forEach(({ obj, start }) => {
    const isLeft = !hasFrame && !carrierOf(obj)
    obj.set({ left: start.x + (isLeft ? 0 : dx), top: start.y + (isLeft ? 0 : dy) })
    obj.setCoords()
  })
}

// 動かしているもののうち、つかんだもの（押した所にあるか、いちばん近いもの）。
// フレームは入れ子にしないため、つなぐ線と要素の上の書き込みは並べないため、ほかに無いときだけ数える
const findLead = (objects: fabric.Object[], at: Point2D): fabric.Object | undefined => {
  const contents = objects.filter((o) => !isFrame(o))
  const carrierOf = createCarrierLookup(contents)
  const arranged = contents.filter((o) => !isConnector(o) && !carrierOf(o))
  const distanceTo = (obj: fabric.Object): number => {
    const { left, top, width, height } = getSceneBox(obj)
    const dx = Math.max(left - at.x, 0, at.x - left - width)
    const dy = Math.max(top - at.y, 0, at.y - top - height)
    return Math.hypot(dx, dy)
  }
  return (arranged.length > 0 ? arranged : contents)
    .map((obj) => ({ obj, distance: distanceTo(obj) }))
    .sort((a, b) => a.distance - b.distance)[0]?.obj
}

// いま離したら中に入るフレーム
const findDropFrame = (canvas: fabric.Canvas, lead: fabric.Object): fabric.Object | null => {
  const { layers, openGroupIds, componentEdit } = useCanvasStore.getState()
  if (openGroupIds.length > 0) return null
  const parentId = settledParentIdFor(canvas, layers, lead, editScopeOf(componentEdit))
  const layer = frameLayerAt(getLayerTree(layers), parentId)
  return canvas.getObjects().find((o) => !!layer && o.data?.id === layer.objectId) ?? null
}

// フレームの操作。動かすと中身も付いてきて、要素を重ねて離すと中に入る
export const useFrames = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let followers: Follower[] = []
    let dropFrame: fabric.Object | null = null
    let dropLine: [Point2D, Point2D] | null = null
    let lead: fabric.Object | undefined
    // 端を引く前の線が、要素につながっていたか
    let wasConnected = false

    const setDropFrame = (frame: fabric.Object | null, moving: fabric.Object[] = []) => {
      dropFrame = frame
      dropLine = frame
        ? findDropLine(canvas, useCanvasStore.getState().layers, frame, moving, lead)
        : null
      // フレームより奥にある要素は、中に入れようとしている間だけ手前に描く（隠れて見えなくなるため）
      const objects = canvas.getObjects()
      const isBehind = !!frame && moving.some((o) => objects.indexOf(o) < objects.indexOf(frame))
      canvas.preserveObjectStacking = !isBehind
    }

    const handleStart = ({ transform, e }: CanvasEvent) => {
      followers = []
      lead = undefined
      setDropFrame(null)
      wasConnected = !!transform && isConnector(transform.target)
      if (!transform || transform.action !== 'drag') return
      const { layers } = useCanvasStore.getState()
      const moving = selectedObjectsOf(transform.target)
      lead = findLead(moving, canvas.getPointer(e))
      followers = getFollowers(canvas, layers, moving).map((obj) => ({
        obj,
        start: { x: obj.left ?? 0, y: obj.top ?? 0 },
      }))
    }

    const handleMoving = ({ target, transform }: CanvasEvent) => {
      if (!target || !transform) return
      const { left = 0, top = 0 } = transform.original as { left?: number; top?: number }
      const moving = selectedObjectsOf(target)
      placeFollowers(followers, moving, (target.left ?? 0) - left, (target.top ?? 0) - top)
      setDropFrame(lead ? findDropFrame(canvas, lead) : null, moving)
    }

    const finish = () => {
      followers = []
      setDropFrame(null)
    }

    const handleModified = ({ target, transform }: CanvasEvent) => {
      finish()
      const { layers, settleFrames, isUndoRedoAction } = useCanvasStore.getState()
      if (isUndoRedoAction) return
      // 端を引いてつながりを外した線は、そこに新しく引いたときと同じに扱う（並びに割り込ませない）
      // （詳細設定やキーで変えたときは transform が無い。そのときの対象は、前に端を引いた線とは限らない）
      const isEndMoved = !!transform && transform.action !== 'drag' && wasConnected
      if (target && isEndMoved && !isConnector(target)) {
        markDrawn(canvas, layers, [target])
        settleFrames([target], target)
        return
      }
      const isDragged = !!target && transform?.action === 'drag'
      settleFrames(isDragged ? selectedObjectsOf(target) : [], isDragged ? lead : undefined)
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
      if (dropLine) {
        const [from, to] = dropLine.map((p) => toScreen(canvas, p))
        ctx.beginPath()
        ctx.moveTo(from.x, from.y)
        ctx.lineTo(to.x, to.y)
        ctx.stroke()
      }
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
