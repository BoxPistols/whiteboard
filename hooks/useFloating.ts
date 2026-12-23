import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  getViewBounds,
  isOverlapping,
  placeNear,
  type AnchorRect,
  type Placement,
  type Position,
} from '@/lib/dom/placement'

interface PlacedPosition extends Position {
  isCovering: boolean
}

interface FloatingOptions extends Placement {
  // はみ出してよい範囲。指定が無ければ、画面の見えている範囲
  getBounds?: () => AnchorRect
  // できるだけ隠したくない範囲
  getAvoid?: () => AnchorRect | null
  // 位置が決まったときと、その後で、隠したくない範囲に重なるかどうかが変わったときに呼ぶ
  onPlace?: () => void
}

// 小窓を、元の要素のそばに置き続ける。返す値は、そのまま style に渡す（position は fixed にする）
export const useFloating = (
  ref: RefObject<HTMLElement | null>,
  getAnchor: () => AnchorRect | null,
  { getBounds = getViewBounds, getAvoid, onPlace, ...placement }: FloatingOptions
): React.CSSProperties => {
  const [placed, setPlaced] = useState<PlacedPosition | null>(null)

  const update = () => {
    const element = ref.current
    const anchor = getAnchor()
    if (!element || !anchor) return
    const size = { width: element.offsetWidth, height: element.offsetHeight }
    const avoid = getAvoid?.()
    const { left, top } = placeNear(anchor, size, getBounds(), placement, avoid)
    const isCovering = !!avoid && isOverlapping({ left, top }, size, avoid)
    setPlaced((p) =>
      p && p.left === left && p.top === top && p.isCovering === isCovering
        ? p
        : { left, top, isCovering }
    )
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

  const isCovering = placed?.isCovering
  useEffect(() => {
    if (isCovering !== undefined) onPlace?.()
  }, [onPlace, isCovering])

  // 位置が決まるまでは見せない（visibility で隠すと、開いた直後にフォーカスを移せない）
  return placed ? { left: placed.left, top: placed.top } : { left: 0, top: 0, opacity: 0 }
}
