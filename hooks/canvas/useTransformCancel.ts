import { useEffect } from 'react'
import { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { ACTION_CANCEL_EVENT, startPointerAction } from '@/lib/canvas/pointerAction'
import { getLinearEndpoints, isLinearObject, setLinearEndpoints } from '@/lib/geometry/linear'
import { applyResize, captureGeometry } from '@/lib/geometry/resize'

const TEXT_BOX_PROPS = ['width', 'fontSize'] as const

// 変形を始める前の状態を控え、元に戻すための関数を返す
const captureState = (obj: fabric.Object): (() => void) => {
  const { data, angle = 0 } = obj
  if (isLinearObject(obj)) {
    const [start, end] = getLinearEndpoints(obj)
    const snapshot = captureGeometry(obj)
    return () => {
      applyResize(snapshot, 1, 1, 'scale', {
        point: snapshot.center,
        originX: 'center',
        originY: 'center',
      })
      obj.data = data
      setLinearEndpoints(obj, start, end)
    }
  }
  const snapshot = captureGeometry(obj)
  const { x, y } = obj.getCenterPoint()
  const textProps =
    obj.type === 'textbox'
      ? Object.fromEntries(TEXT_BOX_PROPS.map((key) => [key, (obj as fabric.Textbox)[key]]))
      : null
  return () => {
    const anchor = { point: { x, y }, originX: 'center', originY: 'center' }
    applyResize(snapshot, 1, 1, 'scale', anchor)
    obj.data = data
    if (textProps) obj.set(textProps as Partial<fabric.Object>)
    obj.set({ angle })
    obj.setPositionByOrigin(new fabric.Point(x, y), 'center', 'center')
    obj.dirty = true
    obj.setCoords()
  }
}

// 移動・拡大・回転を Esc などで中止したとき、始める前の状態へ戻す
export const useTransformCancel = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let restore: (() => void) | null = null
    const handleStart = ({ transform }: CanvasEvent) => {
      restore = transform ? captureState(transform.target) : null
    }
    const handleCancel = () => {
      if (internalsOf(canvas)._currentTransform) restore?.()
      restore = null
    }
    return listen(canvas, {
      'mouse:down:before': () => startPointerAction(canvas),
      'before:transform': handleStart,
      [ACTION_CANCEL_EVENT]: handleCancel,
      'mouse:up': () => {
        restore = null
      },
    })
  }, [canvas])
}
