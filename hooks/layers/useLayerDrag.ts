import { useRef, useState } from 'react'
import {
  findDropPlace,
  findLastPlace,
  getLayerTree,
  pickOutermost,
  zoneAt,
  type DropPlace,
  type LayerRowData,
} from '@/lib/editor/layerTree'
import { useCanvasStore } from '@/lib/store'
import { layerIdAt, ratioInRow, releaseFocus } from './layerElements'
import { selectFromList } from './useRevealSelection'

// ボードが受け取る部品や画像と区別する。ボードの上で離しても何も起きない
const LAYER_DRAG_TYPE = 'application/x-twb-layer'

const isSamePlace = (a: DropPlace | null, b: DropPlace | null): boolean =>
  a?.rowId === b?.rowId && a?.zone === b?.zone

// 行のドラッグで、重なり順と所属を変える。選んでいる行をつかむと、選んだものをまとめて動かす
export const useLayerDrag = (rows: LayerRowData[]) => {
  const [draggedIds, setDraggedIds] = useState<string[]>([])
  const [place, setPlace] = useState<DropPlace | null>(null)
  const frame = useRef(0)

  const placeAt = (e: React.DragEvent): DropPlace | null => {
    if (draggedIds.length === 0) return null
    const id = layerIdAt(e.target)
    const row = rows.find((r) => r.layer.id === id)
    const tree = getLayerTree(useCanvasStore.getState().layers)
    if (!row) return findLastPlace(tree, draggedIds, rows)
    return findDropPlace(tree, draggedIds, row, zoneAt(row.layer, ratioInRow(e)))
  }

  const finish = () => {
    cancelAnimationFrame(frame.current)
    setDraggedIds([])
    setPlace(null)
    releaseFocus()
  }

  const handleDragStart = (e: React.DragEvent) => {
    const id = layerIdAt(e.target)
    if (!id) return
    const { selectedLayerIds: selected, setHoveredObjectId } = useCanvasStore.getState()
    const ids = selected.includes(id) ? selected : [id]
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData(LAYER_DRAG_TYPE, ids.join())
    setHoveredObjectId(null)
    // ポインターに付いて動く写しが薄くならないよう、ブラウザが行を写し終えてから見た目を変える
    frame.current = requestAnimationFrame(() => setDraggedIds(ids))
  }

  const handleDragOver = (e: React.DragEvent) => {
    const next = placeAt(e)
    if (next) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
    }
    if (!isSamePlace(place, next)) setPlace(next)
  }

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPlace(null)
  }

  const handleDrop = (e: React.DragEvent) => {
    const next = placeAt(e)
    if (!next) return
    e.preventDefault()
    const { layers, moveLayers } = useCanvasStore.getState()
    const ids = pickOutermost(getLayerTree(layers), draggedIds).map((l) => l.id)
    moveLayers(ids, next.parentId, next.index)
    selectFromList(ids)
    finish()
  }

  return {
    draggedIds,
    place,
    dragHandlers: {
      onDragStart: handleDragStart,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDrop: handleDrop,
      onDragEnd: finish,
    },
  }
}
