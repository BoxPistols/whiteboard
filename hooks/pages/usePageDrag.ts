import { useState, type RefObject } from 'react'
import { usePointerDrag, type PointerDrag } from '@/hooks/usePointerDrag'
import { scrollNearEdge } from '@/lib/dom/dragGesture'
import { tipTargetOf } from '@/lib/dom/tipTarget'
import { useCanvasStore } from '@/lib/store'

export const PAGE_ROW_ATTRIBUTE = 'data-page-row'

const rowsOf = (list: HTMLElement): HTMLElement[] => [
  ...list.querySelectorAll<HTMLElement>(`[${PAGE_ROW_ATTRIBUTE}]`),
]

// 高さ y で離したときに入る場所。いまの場所と変わらない所では null
const findDropIndex = (list: HTMLElement, id: string, y: number): number | null => {
  const rows = rowsOf(list)
  const from = rows.findIndex((row) => row.getAttribute(PAGE_ROW_ATTRIBUTE) === id)
  const index = rows.filter((row) => {
    const { top, height } = row.getBoundingClientRect()
    return y > top + height / 2
  }).length
  return index === from || index === from + 1 ? null : index
}

interface PageDrag {
  // つかんでいるもの（item はページの id）
  drag: PointerDrag<string> | null
  // いま離すと入る場所
  dropIndex: number | null
}

// 行をつかんで、ページの順番を変える
export const usePageDrag = (listRef: RefObject<HTMLElement | null>): PageDrag => {
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  const drag = usePointerDrag<string>(listRef, {
    pick: (target) => {
      // 1枚だけなら、並べ替えるものが無い
      const { pages } = useCanvasStore.getState()
      if (pages.length < 2 || target.closest('input') || tipTargetOf(target)) return null
      const row = target.closest(`[${PAGE_ROW_ATTRIBUTE}]`)
      return row?.getAttribute(PAGE_ROW_ATTRIBUTE) ?? null
    },
    onDrag: (id, { y }) => {
      const list = listRef.current
      if (!list) return
      scrollNearEdge(list, y)
      setDropIndex(findDropIndex(list, id, y))
    },
    onDrop: (id, { y }) => {
      const { pages, movePage } = useCanvasStore.getState()
      const to = listRef.current && findDropIndex(listRef.current, id, y)
      if (to === null) return
      // 自分が抜けた分、後ろの場所は1つ前になる
      const from = pages.findIndex((p) => p.id === id)
      movePage(id, to > from ? to - 1 : to)
    },
    onEnd: () => setDropIndex(null),
  })

  return { drag, dropIndex }
}
