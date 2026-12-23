import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { boxToScreen, panBy } from '@/lib/canvas/viewport'
import { getSceneBox } from '@/lib/geometry/absolute'
import { getActiveTarget } from '@/lib/text/editingOwner'
import { getActiveEditor } from '@/lib/text/inlineEditor'

// 書いている文字と、キーボードの間に空ける距離（操作バーの分を含む）
const MARGIN = 72
const TOP_MARGIN = 16

// 端末のキーボードで、書いている文字が隠れないようにボードを動かす。書き終えたら元に戻す
export const useKeyboardReveal = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!canvas || !viewport) return
    let moved = 0

    const reveal = () => {
      const target = getActiveEditor(canvas) && getActiveTarget(canvas)
      const isKeyboardOpen = window.innerHeight - viewport.height > MARGIN
      if (!target || !isKeyboardOpen) return
      const { top: offset } = canvas.getElement().getBoundingClientRect()
      const box = boxToScreen(canvas, getSceneBox(target))
      const limit = viewport.offsetTop + viewport.height - offset - MARGIN
      // 大きな要素は、上端が見えるところまでにとどめる
      const shift = Math.min(box.top + box.height - limit, box.top - TOP_MARGIN)
      if (shift <= 0) return
      panBy(canvas, 0, -shift)
      moved += shift
    }
    const restore = () => {
      if (moved) panBy(canvas, 0, moved)
      moved = 0
    }

    const unlisten = listen(canvas, {
      'text:editing:entered': reveal,
      'text:editing:exited': restore,
    })
    viewport.addEventListener('resize', reveal)
    return () => {
      unlisten()
      viewport.removeEventListener('resize', reveal)
    }
  }, [canvas])
}
