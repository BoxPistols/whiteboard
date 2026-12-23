import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { captureObjects } from '@/lib/canvas/objectState'
import { ACTION_CANCEL_EVENT, startPointerAction } from '@/lib/canvas/pointerAction'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { getFollowers } from '@/lib/frames/followers'
import { useCanvasStore } from '@/lib/store'

// 移動・拡大・回転を Esc などで中止したとき、始める前の状態へ戻す
export const useTransformCancel = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let restore: (() => void) | null = null
    const handleStart = ({ transform }: CanvasEvent) => {
      restore = null
      // 文字を書いている間は、文字の範囲を選んでいるだけで、要素は動かない
      if (!transform || (transform.target as fabric.IText).isEditing) return
      const { target } = transform
      const objects = selectedObjectsOf(target)
      const followers = getFollowers(canvas, useCanvasStore.getState().layers, objects)
      restore = captureObjects([target, ...objects, ...followers])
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
