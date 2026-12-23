import { useEffect, useState } from 'react'
import { tipTargetOf } from '@/lib/dom/tipTarget'

const LONG_PRESS_MS = 500
// 指で隠れて読めないため、離した後も少し残す
const LINGER_MS = 1500
// これより動いたら、長押しではなく画面を送る操作とみなす
const MOVE_TOLERANCE_PX = 10

// 指で長押しした部品。名前を確かめるためのもので、離してもボタンの操作は行わない
export const useLongPressedTip = (): HTMLElement | null => {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    let pressed: HTMLElement | null = null
    let start = { x: 0, y: 0 }
    let isHeld = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const hold = () => {
      clearTimeout(timer)
      isHeld = true
      setTarget(pressed)
    }
    const release = () => {
      clearTimeout(timer)
      pressed = null
      if (!isHeld) return
      timer = setTimeout(() => {
        isHeld = false
        setTarget(null)
      }, LINGER_MS)
    }
    const handleDown = (e: PointerEvent) => {
      clearTimeout(timer)
      isHeld = false
      setTarget(null)
      pressed = e.pointerType === 'touch' && e.isPrimary ? tipTargetOf(e.target) : null
      start = { x: e.clientX, y: e.clientY }
      if (pressed) timer = setTimeout(hold, LONG_PRESS_MS)
    }
    const handleMove = (e: PointerEvent) => {
      if (!pressed || isHeld) return
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_TOLERANCE_PX) release()
    }
    // 長押しで届く、ボタンの載っている行のメニューや、離したときのボタンの操作を止める
    const suppress = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
    }
    const handleContextMenu = (e: MouseEvent) => {
      if (!pressed) return
      suppress(e)
      hold()
    }
    const handleClick = (e: MouseEvent) => {
      if (isHeld) suppress(e)
    }

    window.addEventListener('pointerdown', handleDown, true)
    window.addEventListener('pointermove', handleMove, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('contextmenu', handleContextMenu, true)
    window.addEventListener('click', handleClick, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointerdown', handleDown, true)
      window.removeEventListener('pointermove', handleMove, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('contextmenu', handleContextMenu, true)
      window.removeEventListener('click', handleClick, true)
    }
  }, [])

  return target
}
