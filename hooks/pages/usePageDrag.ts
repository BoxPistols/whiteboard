import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useCanvasStore } from '@/lib/store'

// 行と、指でつかむ印。マウスは行のどこからでも、指は縦のスクロールと区別するため印からだけ動かす
export const PAGE_ROW_ATTRIBUTE = 'data-page-row'
export const PAGE_GRIP_ATTRIBUTE = 'data-page-grip'

// これより小さな動きは、クリックの揺れとみなす
const DRAG_THRESHOLD = 4
// 一覧の端にこれだけ近づいたら、隠れている行を送る
const EDGE = 28
const SCROLL_STEP = 6

interface PageDrag {
  id: string
  // 入る場所。動かしても並びが変わらない所では null
  index: number | null
}

const rowsOf = (list: HTMLElement): HTMLElement[] => [
  ...list.querySelectorAll<HTMLElement>(`[${PAGE_ROW_ATTRIBUTE}]`),
]

const findDropIndex = (list: HTMLElement, from: number, y: number): number | null => {
  const index = rowsOf(list).filter((row) => {
    const { top, height } = row.getBoundingClientRect()
    return y > top + height / 2
  }).length
  return index === from || index === from + 1 ? null : index
}

const scrollNearEdge = (list: HTMLElement, y: number): void => {
  const { top, bottom } = list.getBoundingClientRect()
  if (y < top + EDGE) list.scrollTop -= SCROLL_STEP
  else if (y > bottom - EDGE) list.scrollTop += SCROLL_STEP
}

// 動かし終えて離したときの click で、ページが替わらないようにする
const swallowClick = (): void => {
  const block = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }
  window.addEventListener('click', block, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', block, true))
}

// 行のドラッグで、ページの順番を変える
export const usePageDrag = (listRef: RefObject<HTMLElement | null>) => {
  const [drag, setDrag] = useState<PageDrag | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const isDraggingRef = useRef(false)
  // 動かしている間の Esc は、一覧を閉じずに、動かすのをやめる。
  // 閉じるキーを待つ小窓より先に受け取れるよう、開いたときから待っておく
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isDraggingRef.current) return
      e.preventDefault()
      e.stopImmediatePropagation()
      stopRef.current?.()
      window.addEventListener('pointerup', swallowClick, { once: true })
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      stopRef.current?.()
    }
  }, [])

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      const list = listRef.current
      const target = e.target as Element
      const row = target.closest<HTMLElement>(`[${PAGE_ROW_ATTRIBUTE}]`)
      const id = row?.getAttribute(PAGE_ROW_ATTRIBUTE)
      const isHandle =
        e.pointerType === 'mouse'
          ? !target.closest('input')
          : !!target.closest(`[${PAGE_GRIP_ATTRIBUTE}]`)
      if (!list || !row || !id || !isHandle || !e.isPrimary || e.button !== 0) return
      const from = rowsOf(list).indexOf(row)
      const start = { x: e.clientX, y: e.clientY }
      let y = start.y
      let index: number | null = null
      let frame = 0

      const update = () => {
        scrollNearEdge(list, y)
        const next = findDropIndex(list, from, y)
        if (!frame || next !== index) setDrag({ id, index: next })
        index = next
        frame = requestAnimationFrame(update)
      }
      const handleMove = (move: PointerEvent) => {
        y = move.clientY
        const distance = Math.hypot(move.clientX - start.x, y - start.y)
        if (frame || distance < DRAG_THRESHOLD) return
        isDraggingRef.current = true
        update()
      }
      const stop = () => {
        cancelAnimationFrame(frame)
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', handleUp)
        window.removeEventListener('pointercancel', stop)
        stopRef.current = null
        isDraggingRef.current = false
        if (frame) setDrag(null)
      }
      const handleUp = () => {
        if (frame) {
          swallowClick()
          const to = findDropIndex(list, from, y)
          // 自分が抜けた分、後ろの場所は1つ前になる
          if (to !== null) useCanvasStore.getState().movePage(id, to > from ? to - 1 : to)
        }
        stop()
      }
      stopRef.current?.()
      stopRef.current = stop
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      window.addEventListener('pointercancel', stop)
    },
    [listRef]
  )
  return { drag, handlePointerDown }
}
