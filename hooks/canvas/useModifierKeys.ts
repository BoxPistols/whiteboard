import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { refreshPointerAction } from '@/lib/canvas/pointerAction'

const MODIFIER_KEYS = new Set(['Shift', 'Alt', 'Control', 'Meta'])

// 引いている・描いている途中に Shift・Alt・⌘ を押したり離したりしたら、手を動かさなくても形に表す
export const useModifierKeys = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleKey = (e: KeyboardEvent) => {
      if (!e.repeat && MODIFIER_KEYS.has(e.key)) refreshPointerAction(canvas)
    }
    window.addEventListener('keydown', handleKey)
    window.addEventListener('keyup', handleKey)
    return () => {
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('keyup', handleKey)
    }
  }, [canvas])
}
