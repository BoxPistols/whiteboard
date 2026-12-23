import { useEffect, useState } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { ACTION_CANCEL_EVENT, isPointerActionActive } from '@/lib/canvas/pointerAction'
import { describeSelection } from '@/lib/commands/selectionText'
import { useCanvasStore } from '@/lib/store'

// 続けて変わったときに、最後の1回だけを読み上げるための間
const WAIT_MS = 150

// 選択が変わったときに読み上げる文。つかんでいる間の変化は、離してから伝える
export const useSelectionText = (canvas: fabric.Canvas | null): string => {
  const [text, setText] = useState('')
  useEffect(() => {
    if (!canvas) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let isPending = false

    const update = () => {
      if (isPointerActionActive(canvas) || internalsOf(canvas)._currentTransform) return
      isPending = false
      setText(describeSelection(canvas, useCanvasStore.getState().layers))
    }
    const schedule = () => {
      isPending = true
      clearTimeout(timer)
      timer = setTimeout(update, WAIT_MS)
    }
    const resume = () => {
      if (isPending) schedule()
    }
    const unlisten = listen(canvas, {
      'selection:created': schedule,
      'selection:updated': schedule,
      'selection:cleared': schedule,
      'mouse:up': resume,
      [ACTION_CANCEL_EVENT]: resume,
    })
    return () => {
      clearTimeout(timer)
      unlisten()
    }
  }, [canvas])
  return text
}
