import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { internalsOf } from '@/lib/canvas/internals'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'

// 続けて押したとみなす間隔（ミリ秒）と、その間に手や指が揺れる幅（px）
const REPEAT_MS = 500
const REPEAT_SLOP = 24
// 押したまま、これより動いたら引いたとみなす幅（px）
const DRAG_SLOP = 4
const MOUSE_EVENTS = ['mousedown', 'click', 'dblclick'] as const

interface Press {
  x: number
  y: number
  time: number
  isOnBoard: boolean
  // 押したボタンなど
  element: Element | null
  // 押したものが載っていた、メニューや小窓
  floating: Element | null
}

// 押したものが消えるか動くかして、押した所にもう無いか。
// 道具を選んですぐ、そのそばから描き始めたときは、道具が残っているため当てはまらない
const hasLeft = ({ element, x, y }: Press): boolean => {
  if (!element) return false
  const { left, right, top, bottom } = element.getBoundingClientRect()
  return !element.isConnected || x < left || x > right || y < top || y > bottom
}

// ボタンやメニューを続けて2回押すと、1回目で消えたときに、2回目がその下にあるものへ届き、
// 文字の入力が始まったり、別の部品が置かれたりする。この2回目は、どこにも渡さない。
// ボードを押してすぐに引いたときの、ダブルクリックのイベントも渡さない
export const useStrayPress = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { wrapperEl } = internalsOf(canvas)
    let last: Press | null = null
    let isStray = false
    // ダブルクリックの1回目が、ボードの外の道具だったか
    let isSplit = false
    // 押したまま動かした（引いた・囲んだ・画面を動かした）か
    let isDragged = false

    const handlePress = ({ target, clientX: x, clientY: y, timeStamp: time }: PointerEvent) => {
      const pressed = target instanceof Element ? target : null
      const isOnBoard = wrapperEl.contains(pressed)
      isDragged = false
      const isRepeat =
        !!last && time - last.time < REPEAT_MS && Math.hypot(x - last.x, y - last.y) < REPEAT_SLOP
      const isGone = isOnBoard
        ? !!last && !last.isOnBoard && hasLeft(last)
        : last?.floating?.isConnected === false
      isStray = isRepeat && isGone
      isSplit = isOnBoard && !!last && !last.isOnBoard
      const element = pressed?.closest('button') ?? pressed
      const floating = pressed?.closest(`[${FLOATING_ATTRIBUTE}]`) ?? null
      last = last && isStray ? { ...last, time } : { x, y, time, isOnBoard, element, floating }
    }
    const handleMove = ({ buttons, clientX: x, clientY: y }: PointerEvent) => {
      if (buttons === 0 || !last) return
      isDragged ||= Math.hypot(x - last.x, y - last.y) >= DRAG_SLOP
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

    // 道具のそばで続けて押しても、文字を書き始めない。
    // 選んですぐに引いたときも、ブラウザはダブルクリックと数えるため、同じように止める
    const blockDouble = (e: MouseEvent) => {
      if ((isSplit || isDragged) && wrapperEl.contains(e.target as Node))
        e.stopImmediatePropagation()
    }

    const options = { capture: true, passive: false }
    window.addEventListener('pointerdown', handlePress, true)
    MOUSE_EVENTS.forEach((type) => window.addEventListener(type, blockMouse, true))
    window.addEventListener('pointermove', handleMove, true)
    window.addEventListener('dblclick', blockDouble, true)
    wrapperEl.addEventListener('touchstart', block, options)
    return () => {
      window.removeEventListener('pointerdown', handlePress, true)
      MOUSE_EVENTS.forEach((type) => window.removeEventListener(type, blockMouse, true))
      window.removeEventListener('pointermove', handleMove, true)
      window.removeEventListener('dblclick', blockDouble, true)
      wrapperEl.removeEventListener('touchstart', block, options)
    }
  }, [canvas])
}
