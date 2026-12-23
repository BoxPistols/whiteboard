import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { getViewBounds, placeNear, type AnchorRect, type Placement } from '@/lib/dom/placement'

type Position = { left: number; top: number }

// 小窓を、元の要素のそばに置き続ける。返り値をそのまま style に渡す（position は fixed にする）
export const useFloating = (
  ref: RefObject<HTMLElement | null>,
  getAnchor: () => AnchorRect | null,
  placement: Placement,
  // はみ出してよい範囲。指定が無ければ、画面の見えている範囲
  getBounds: () => AnchorRect = getViewBounds
): React.CSSProperties => {
  const [position, setPosition] = useState<Position | null>(null)

  const update = () => {
    const element = ref.current
    const anchor = getAnchor()
    if (!element || !anchor) return
    const size = { width: element.offsetWidth, height: element.offsetHeight }
    const next = placeNear(anchor, size, getBounds(), placement)
    setPosition((p) => (p && p.left === next.left && p.top === next.top ? p : next))
  }
  const updateRef = useRef(update)
  // 元の要素が動くこともあるため、描き直すたびに位置を合わせる
  useLayoutEffect(() => {
    updateRef.current = update
    update()
  })

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const handleChange = () => updateRef.current()
    const observer = new ResizeObserver(handleChange)
    observer.observe(element)
    window.addEventListener('resize', handleChange)
    // 元の要素が載っているパネルの中を動かしたときも受け取る（scroll は親へ伝わらない）
    window.addEventListener('scroll', handleChange, true)
    window.visualViewport?.addEventListener('resize', handleChange)
    window.visualViewport?.addEventListener('scroll', handleChange)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', handleChange)
      window.removeEventListener('scroll', handleChange, true)
      window.visualViewport?.removeEventListener('resize', handleChange)
      window.visualViewport?.removeEventListener('scroll', handleChange)
    }
  }, [ref])

  // 位置が決まるまでは見せない（visibility で隠すと、開いた直後にフォーカスを移せない）
  return position ?? { left: 0, top: 0, opacity: 0 }
}
