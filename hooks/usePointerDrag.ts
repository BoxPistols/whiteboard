import { useEffect, useRef, useState, type RefObject } from 'react'
import { listenDrag, type DragHandlers } from '@/lib/dom/dragGesture'
import type { Point2D } from '@/lib/geometry/linear'

// つかんでいるもの。at は、つかんだときのポインターの位置
export interface PointerDrag<T> {
  item: T
  at: Point2D
  isTouch: boolean
}

type PointerDragOptions<T> = Pick<DragHandlers<T>, 'pick' | 'onDrag' | 'onDrop'> &
  Partial<Pick<DragHandlers<T>, 'onEnd'>>

// 一覧の中のものを、マウス・指・ペンでつかんで動かす。つかんでいる間だけ、それを返す
export const usePointerDrag = <T>(
  areaRef: RefObject<HTMLElement | null>,
  options: PointerDragOptions<T>
): PointerDrag<T> | null => {
  const [drag, setDrag] = useState<PointerDrag<T> | null>(null)
  const optionsRef = useRef(options)
  useEffect(() => {
    optionsRef.current = options
  })

  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    return listenDrag<T>(area, () => ({
      ...optionsRef.current,
      onLift: (item, at, isTouch) => setDrag({ item, at, isTouch }),
      onEnd: () => {
        setDrag(null)
        optionsRef.current.onEnd?.()
      },
    }))
  }, [areaRef])

  return drag
}
