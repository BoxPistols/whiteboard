import { useCanvasStore } from '../store'

// カーソルの下にある要素を伝える。同じものなら、画面を描き直さない
export const setHovered = (id: string | null): void => {
  const { hoveredObjectId, setHoveredObjectId } = useCanvasStore.getState()
  if (id !== hoveredObjectId) setHoveredObjectId(id)
}
