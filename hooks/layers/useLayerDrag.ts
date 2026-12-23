import { useRef, useState, type RefObject } from 'react'
import { usePointerDrag, type PointerDrag } from '@/hooks/usePointerDrag'
import { scrollNearEdge } from '@/lib/dom/dragGesture'
import { setHovered } from '@/lib/editor/hover'
import {
  findDropPlace,
  findLastPlace,
  getLayerTree,
  isExpanded,
  pickOutermost,
  zoneAt,
  type DropPlace,
  type LayerRowData,
} from '@/lib/editor/layerTree'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'
import { findRowAt, layerIdAt, releaseFocus } from './layerElements'
import { selectFromList } from './useRevealSelection'

// 指は一覧から外れやすいため、このくらいまでなら外れても落とせる
const REACH = 60
// 閉じた入れ物の上で、これだけ止まっていると開く
const OPEN_MS = 600

const isSamePlace = (a: DropPlace | null, b: DropPlace | null): boolean =>
  a?.rowId === b?.rowId && a?.zone === b?.zone && a?.depth === b?.depth

const isWithinReach = (list: HTMLElement, { x, y }: Point2D): boolean => {
  const { left, right, top, bottom } = list.getBoundingClientRect()
  return x > left - REACH && x < right + REACH && y > top - REACH && y < bottom + REACH
}

interface LayerDrag {
  // つかんでいるもの（item はレイヤーの id）
  drag: PointerDrag<string[]> | null
  // いま離すと入る場所
  place: DropPlace | null
}

// 行をつかんで、重なり順と所属を変える。選んでいる行をつかむと、選んだものをまとめて動かす。
// ほかの行に重ねて離すと、2つをまとめた新しいフォルダになる
export const useLayerDrag = (
  listRef: RefObject<HTMLElement | null>,
  rows: LayerRowData[]
): LayerDrag => {
  const [place, setPlace] = useState<DropPlace | null>(null)
  const waiting = useRef<{ id: string; since: number } | null>(null)

  const placeAt = (ids: string[], at: Point2D): DropPlace | null => {
    const list = listRef.current
    if (!list || !isWithinReach(list, at)) return null
    const { layers, componentEdit } = useCanvasStore.getState()
    const tree = getLayerTree(layers)
    const { top, bottom } = list.getBoundingClientRect()
    const { index, ratio } = findRowAt(list, Math.max(top, Math.min(at.y, bottom - 1)))
    const row = rows[index]
    if (!row) return findLastPlace(tree, ids, rows)
    // 部品の中身にはフォルダを残せないため、部品の編集中はまとめない
    return findDropPlace(tree, ids, row, zoneAt(row.layer, ratio, !componentEdit))
  }

  const openWhenHeld = (next: DropPlace | null) => {
    const row = next?.zone === 'inside' && rows.find((r) => r.layer.id === next.rowId)
    if (!row || !row.hasChildren || isExpanded(row.layer)) waiting.current = null
    else if (waiting.current?.id !== row.layer.id) {
      waiting.current = { id: row.layer.id, since: Date.now() }
    } else if (Date.now() - waiting.current.since > OPEN_MS) {
      useCanvasStore.getState().setLayersExpanded([row.layer.id], true)
    }
  }

  const drag = usePointerDrag<string[]>(listRef, {
    pick: (target) => {
      const id = target.closest('button, input') ? null : layerIdAt(target)
      if (!id) return null
      const { selectedLayerIds: selected } = useCanvasStore.getState()
      return selected.includes(id) ? selected : [id]
    },
    onDrag: (ids, at) => {
      const list = listRef.current
      if (list && isWithinReach(list, at)) scrollNearEdge(list, at.y)
      setHovered(null)
      const next = placeAt(ids, at)
      openWhenHeld(next)
      setPlace((shown) => (isSamePlace(shown, next) ? shown : next))
    },
    onDrop: (ids, at) => {
      const next = placeAt(ids, at)
      if (!next) return
      const { layers, moveLayers, groupLayersIntoFolder } = useCanvasStore.getState()
      const moved = pickOutermost(getLayerTree(layers), ids).map((l) => l.id)
      if (next.zone === 'merge') {
        groupLayersIntoFolder([...moved, next.rowId], undefined, next.rowId)
        selectFromList(useCanvasStore.getState().selectedLayerIds)
      } else {
        moveLayers(moved, next.parentId, next.index)
        selectFromList(moved)
      }
    },
    onEnd: () => {
      waiting.current = null
      setPlace(null)
      releaseFocus()
    },
  })

  return { drag, place }
}
