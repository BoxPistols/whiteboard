import { useEffect, useState } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { getActiveEditor } from '@/lib/text/writing'

// 書いている文字の一部を選んでいるか
export const useHasTextRange = (canvas: fabric.Canvas): boolean => {
  const [hasRange, setHasRange] = useState(false)
  useEffect(() => {
    const update = () => setHasRange(!!getActiveEditor(canvas)?.getSelectedText())
    // fabric は、範囲を変える直前に知らせることがある。変わった後に調べる
    const updateSoon = () => queueMicrotask(update)
    update()
    return listen(canvas, {
      'text:editing:entered': updateSoon,
      'text:selection:changed': updateSoon,
      'text:changed': updateSoon,
    })
  }, [canvas])
  return hasRange
}
