import { useEffect } from 'react'
import { useCanvasStore } from '@/lib/store'
import { layerIdAt } from './layerElements'

const setHovered = (id: string | null): void => {
  const { hoveredObjectId, setHoveredObjectId } = useCanvasStore.getState()
  if (id !== hoveredObjectId) setHoveredObjectId(id)
}

// 行に乗っている間、ボードの同じ要素を枠で示す
export const useLayerHover = () => {
  // 一覧が閉じると「離れた」が届かないため、枠を残さない
  useEffect(() => () => setHovered(null), [])

  const handleMouseOver = (e: React.MouseEvent) => {
    // 指で触れたときは、離しても「離れた」が届かない
    if (!window.matchMedia('(hover: hover)').matches) return
    const id = layerIdAt(e.target)
    setHovered(useCanvasStore.getState().layers.find((l) => l.id === id)?.objectId ?? null)
  }
  return { handleMouseOver, handleMouseLeave: () => setHovered(null) }
}
