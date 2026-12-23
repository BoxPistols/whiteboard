import { useEffect, useState } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { getEditingOwner } from '@/lib/text/editingOwner'

// 文字を書いている途中かどうか
export const useIsWriting = (canvas: fabric.Canvas | null): boolean => {
  const [isWriting, setIsWriting] = useState(false)
  useEffect(() => {
    if (!canvas) return
    const unlisten = listen(canvas, {
      'text:editing:entered': () => setIsWriting(true),
      'text:editing:exited': () => setIsWriting(false),
      // 図形の中の文字は、重ねた入力欄を取り外して終わるため、上のイベントが届かない
      'object:removed': ({ target }) => {
        if (getEditingOwner(target)) setIsWriting(false)
      },
    })
    return () => {
      unlisten()
      setIsWriting(false)
    }
  }, [canvas])
  return isWriting
}
