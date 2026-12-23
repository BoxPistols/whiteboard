import { revealBox } from '../canvas/clearArea'
import { getSceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'

export { getClearArea, revealBox } from '../canvas/clearArea'

export const revealSelection = (): void => {
  const canvas = useCanvasStore.getState().fabricCanvas
  const target = getActiveTarget(canvas)
  if (canvas && target) revealBox(canvas, getSceneBox(target))
}
