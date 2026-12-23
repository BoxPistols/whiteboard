import { useEffect, useState } from 'react'
import { listen } from '@/lib/canvas/events'
import { canRunCommand } from '@/lib/commands/commands'
import { useCanvasStore } from '@/lib/store'
import type { InputSteps } from '@/lib/text/inputHistory'
import { listenWriting } from '@/lib/text/writing'

const readSteps = (): InputSteps => ({ undo: canRunCommand('undo'), redo: canRunCommand('redo') })

// いま、元に戻す・やり直すが効くか。キーで押したときと同じ決まりで判断する。
// 文字を書いている間は、打つたび、書式を変えるたびに変わる
export const useHistorySteps = (): InputSteps => {
  const canvas = useCanvasStore((s) => s.fabricCanvas)
  const [steps, setSteps] = useState<InputSteps>(readSteps)

  useEffect(() => {
    let isQueued = false
    const read = () => {
      isQueued = false
      const next = readSteps()
      setSteps((prev) => (prev.undo === next.undo && prev.redo === next.redo ? prev : next))
    }
    // 知らせは、操作の途中にも届く。操作がすべて済んでから調べる
    const update = () => {
      if (!isQueued) queueMicrotask(read)
      isQueued = true
    }
    read()
    const unsubscribe = useCanvasStore.subscribe(update)
    if (!canvas) return unsubscribe
    const unlisten = listen(canvas, {
      'text:changed': update,
      'object:modified': update,
    })
    const unlistenWriting = listenWriting(canvas, update)
    return () => {
      unsubscribe()
      unlisten()
      unlistenWriting()
    }
  }, [canvas])

  return steps
}
