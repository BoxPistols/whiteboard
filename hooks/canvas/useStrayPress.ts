import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { internalsOf } from '@/lib/canvas/internals'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'

// 続けて押したとみなす間隔（ミリ秒）と、その間に手や指が揺れる幅（px）
const REPEAT_MS = 500
const REPEAT_SLOP = 24
const MOUSE_EVENTS = ['mousedown', 'click', 'dblclick'] as const

interface Press {
  x: number
  y: number
  time: number
  isOnBoard: boolean
  // 押したものが載っていた、メニューや小窓
  floating: Element | null
}

// ボタンやメニューを続けて2回押すと、1回目で消えたときに、2回目がその下にあるものへ届き、
// 文字の入力が始まったり、別の部品が置かれたりする。この2回目は、どこにも渡さない
export const useStrayPress = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { wrapperEl } = internalsOf(canvas)
    let last: Press | null = null
    let isStray = false

    const handlePress = ({ target, clientX: x, clientY: y, timeStamp: time }: PointerEvent) => {
      const pressed = target instanceof Element ? target : null
      const isOnBoard = wrapperEl.contains(pressed)
      const isRepeat =
        !!last && time - last.time < REPEAT_MS && Math.hypot(x - last.x, y - last.y) < REPEAT_SLOP
      const isGone = isOnBoard ? !last?.isOnBoard : last?.floating?.isConnected === false
      isStray = isRepeat && isGone
      const floating = pressed?.closest(`[${FLOATING_ATTRIBUTE}]`) ?? null
      last = last && isStray ? { ...last, time } : { x, y, time, isOnBoard, floating }
    }
    const block = (e: Event) => {
      if (!isStray) return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    // キーで押したときの click（detail が 0）は止めない
    const blockMouse = (e: MouseEvent) => {
      if (e.detail > 0) block(e)
    }

    const options = { capture: true, passive: false }
    window.addEventListener('pointerdown', handlePress, true)
    MOUSE_EVENTS.forEach((type) => window.addEventListener(type, blockMouse, true))
    wrapperEl.addEventListener('touchstart', block, options)
    return () => {
      window.removeEventListener('pointerdown', handlePress, true)
      MOUSE_EVENTS.forEach((type) => window.removeEventListener(type, blockMouse, true))
      wrapperEl.removeEventListener('touchstart', block, options)
    }
  }, [canvas])
}
