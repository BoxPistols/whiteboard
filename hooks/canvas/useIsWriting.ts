import { useEffect, useState } from 'react'
import type { fabric } from 'fabric'
import { getActiveEditor, listenWriting } from '@/lib/text/writing'

// 文字を書いている途中かどうか
export const useIsWriting = (canvas: fabric.Canvas | null): boolean => {
  const [isWriting, setIsWriting] = useState(false)
  useEffect(() => {
    if (!canvas) return
    // 書いている途中に表示されることもある
    setIsWriting(!!getActiveEditor(canvas))
    const unlisten = listenWriting(canvas, setIsWriting)
    return () => {
      unlisten()
      setIsWriting(false)
    }
  }, [canvas])
  return isWriting
}
