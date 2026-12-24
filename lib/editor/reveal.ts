import { revealBox } from '../canvas/clearArea'
import { getVisibleBox } from '../canvas/viewport'
import { boxesOverlap, getSceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'

export { getClearArea, revealBox } from '../canvas/clearArea'

// 選択中の要素が、いま画面に入っているか（一部だけでもよい）
export const isSelectionInView = (): boolean => {
  const canvas = useCanvasStore.getState().fabricCanvas
  const target = getActiveTarget(canvas)
  return !!canvas && !!target && boxesOverlap(getSceneBox(target), getVisibleBox(canvas))
}

export const revealSelection = (): void => {
  const canvas = useCanvasStore.getState().fabricCanvas
  const target = getActiveTarget(canvas)
  if (canvas && target) revealBox(canvas, getSceneBox(target))
}
