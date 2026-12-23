import { useEffect, useState } from 'react'
import { tipTargetOf } from '@/lib/dom/tipTarget'

const SHOW_DELAY_MS = 300
// 説明が出ている部品から離れた後、隣の部品に着くまでの間（部品どうしのすき間を通る分）
const NEIGHBOR_MS = 300

// マウスを重ねて少し待った部品。説明が出ているときに隣へ移ったら、待たない。
// 押した後は、離れるまで出さない（押して現れたものに重なるため）
export const useHoveredTip = (): HTMLElement | null => {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    let current: HTMLElement | null = null
    let isShown = false
    let leftAt = -Infinity
    let timer: ReturnType<typeof setTimeout> | undefined

    const show = () => {
      isShown = true
      setTarget(current)
    }
    const hide = () => {
      clearTimeout(timer)
      isShown = false
      setTarget(null)
    }
    const move = (next: HTMLElement | null) => {
      if (next === current) return
      if (isShown) leftAt = performance.now()
      hide()
      current = next
      if (!next) return
      if (performance.now() - leftAt < NEIGHBOR_MS) show()
      else timer = setTimeout(show, SHOW_DELAY_MS)
    }
    const handleOver = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') move(tipTargetOf(e.target))
    }
    // 画面の外へ出たときは、次に重なるものが無い
    const handleOut = (e: PointerEvent) => {
      if (!e.relatedTarget) move(null)
    }

    window.addEventListener('pointerover', handleOver, true)
    window.addEventListener('pointerout', handleOut, true)
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('keydown', hide, true)
    return () => {
      hide()
      window.removeEventListener('pointerover', handleOver, true)
      window.removeEventListener('pointerout', handleOut, true)
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('keydown', hide, true)
    }
  }, [])

  return target
}
