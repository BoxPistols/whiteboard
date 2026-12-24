import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { setEdgePanning, trackEdges } from '@/lib/canvas/edgePan'
import { listen } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import {
  ACTION_CANCEL_EVENT,
  isPointerActionActive,
  refreshPointerAction,
} from '@/lib/canvas/pointerAction'
import { panBy } from '@/lib/canvas/viewport'
import { getPointerPosition, isPointerPressed } from '@/lib/dom/pointer'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'

// 端に来てから送り始めるまでの間。端の近くを通っただけで動かないようにする
const DELAY_MS = 150
// 描画が遅れたときに、一度に大きく進まないようにする
const MAX_FRAME_MS = 50
const STILL: Point2D = { x: 0, y: 0 }

// 画面を送ってよい操作の途中か。ペンと消しゴムでは端の近くも描く場所で、
// 回すときは中心が動くと向きを決めにくいため、送らない
const canPan = (canvas: fabric.Canvas): boolean =>
  isPointerPressed() &&
  isPointerActionActive(canvas) &&
  !canvas.isDrawingMode &&
  useCanvasStore.getState().selectedTool !== 'eraser' &&
  internalsOf(canvas)._currentTransform?.action !== 'rotate'

// 要素・つまみ・線の端・囲む範囲・描いている図形を、ボードの端まで引いたら、その先へ画面を送る。
// 引いているものは、ポインターの下に付いてくる
export const useEdgePan = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { upperCanvasEl } = internalsOf(canvas)
    let readSpeed: ReturnType<typeof trackEdges> | null = null
    let frame: number | null = null
    let startedAt = 0
    let last = 0
    // この操作の間に送った量
    let moved = STILL

    const getSpeed = (): Point2D =>
      readSpeed && canPan(canvas)
        ? readSpeed(getPointerPosition(), upperCanvasEl.getBoundingClientRect())
        : STILL
    const isStill = ({ x, y }: Point2D): boolean => x === 0 && y === 0

    const pan = (x: number, y: number) => {
      panBy(canvas, x, y)
      moved = { x: moved.x + x, y: moved.y + y }
    }
    const run = (time: number) => {
      const speed = getSpeed()
      if (isStill(speed)) {
        frame = null
        setEdgePanning(canvas, false)
        return
      }
      frame = requestAnimationFrame(run)
      const seconds = Math.min(time - last, MAX_FRAME_MS) / 1000
      last = time
      if (time - startedAt < DELAY_MS) return
      setEdgePanning(canvas, true)
      pan(-speed.x * seconds, -speed.y * seconds)
      refreshPointerAction(canvas)
    }

    const handleDown = () => {
      readSpeed = trackEdges(getPointerPosition(), upperCanvasEl.getBoundingClientRect())
      moved = STILL
    }
    const handleMove = () => {
      const speed = getSpeed()
      if (frame !== null || isStill(speed)) return
      startedAt = performance.now()
      last = startedAt
      frame = requestAnimationFrame(run)
    }
    // 終えた操作で送った分は、次の操作をやめたときに戻さない
    const handleUp = () => {
      moved = STILL
    }
    // 途中でやめたら、画面も始めた所へ戻す（元に戻った要素が、見えない所に残らないように）
    const handleCancel = () => {
      if (!isStill(moved)) pan(-moved.x, -moved.y)
    }

    const unlisten = listen(canvas, {
      'mouse:down': handleDown,
      'mouse:move': handleMove,
      'mouse:up': handleUp,
      [ACTION_CANCEL_EVENT]: handleCancel,
    })
    return () => {
      if (frame !== null) cancelAnimationFrame(frame)
      unlisten()
    }
  }, [canvas])
}
