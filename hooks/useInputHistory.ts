import { useEffect, useState } from 'react'
import { listen } from '@/lib/canvas/events'
import { useCanvasStore } from '@/lib/store'
import { getInputSteps, type InputSteps } from '@/lib/text/inputHistory'
import { listenWriting } from '@/lib/text/writing'

// 書いている文字に、元に戻す分・やり直す分があるか。打つたび、書式を変えるたびに調べ直す
export const useInputHistory = (): InputSteps => {
  const canvas = useCanvasStore((s) => s.fabricCanvas)
  const [history, setHistory] = useState<InputSteps>({ undo: false, redo: false })

  useEffect(() => {
    if (!canvas) return
    const update = () => {
      const next = getInputSteps(canvas)
      setHistory((prev) => (prev.undo === next.undo && prev.redo === next.redo ? prev : next))
    }
    update()
    const unlisten = listen(canvas, {
      'text:changed': update,
      // 書式を変えたことも、同じ知らせを受けて控えられる。その後に調べる
      'object:modified': () => queueMicrotask(update),
    })
    const unlistenWriting = listenWriting(canvas, update)
    return () => {
      unlisten()
      unlistenWriting()
    }
  }, [canvas])

  return history
}
