import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { clientPointOf } from '@/lib/dom/pointer'
import type { Point2D } from '@/lib/geometry/linear'

// 要素を、ポインターに付けて動かす。start は、ポインターのはじめの位置。
// 遅れて付いてこないよう、描き直しを待たずに、位置を要素へ直接書く
export const useFollowPointer = (
  ref: RefObject<HTMLElement | null>,
  start: Point2D,
  // ポインターの位置と要素の大きさから、要素の左上の位置を決める
  placeAt: (pointer: Point2D, size: { width: number; height: number }) => Point2D
): void => {
  const pointer = useRef(start)
  const placeRef = useRef(placeAt)

  const update = useCallback(() => {
    const element = ref.current
    if (!element) return
    const size = { width: element.offsetWidth, height: element.offsetHeight }
    const { x, y } = placeRef.current(pointer.current, size)
    element.style.transform = `translate(${x}px, ${y}px)`
  }, [ref])

  // 中身が変わると大きさも変わるため、描き直すたびに合わせる
  useLayoutEffect(() => {
    placeRef.current = placeAt
    update()
  })

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (!e.isPrimary) return
      pointer.current = clientPointOf(e)
      update()
    }
    window.addEventListener('pointermove', handleMove)
    return () => window.removeEventListener('pointermove', handleMove)
  }, [update])
}
