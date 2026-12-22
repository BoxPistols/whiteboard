import { useCallback, useRef } from 'react'
import type { fabric } from 'fabric'
import { useCanvasStore } from '@/lib/store'
import { getSelectedRoots, takeSelectedRoots } from '@/lib/editor/objectGraph'

const INITIAL_SHAPE_COUNTS: Record<string, number> = {
  rectangle: 0,
  circle: 0,
  line: 0,
  arrow: 0,
  text: 0,
  sticky: 0,
  pencil: 0,
  paste: 0,
}

// 選択オブジェクトへの操作。複製・グループ・整列などの本体は editSlice にあり、
// ここではキャンバス側の後始末が必要な削除とロックだけを扱う。
export const useCanvasActions = (fabricCanvas: fabric.Canvas | null) => {
  const removeLayer = useCanvasStore((s) => s.removeLayer)
  const setSelectedObjectId = useCanvasStore((s) => s.setSelectedObjectId)
  const saveHistory = useCanvasStore((s) => s.saveHistory)
  const shapeCounterRef = useRef<Record<string, number>>({ ...INITIAL_SHAPE_COUNTS })

  const deleteSelectedObject = useCallback(() => {
    const active = fabricCanvas?.getActiveObject()
    if (!fabricCanvas || !active) return
    const roots = takeSelectedRoots(fabricCanvas)
    // レイヤーパネルから選んだグループ内の要素は canvas 直下に無いため、選択自体を対象にする
    const targets = roots.length > 0 ? roots : [active]
    fabricCanvas.discardActiveObject()
    targets.forEach((obj) => {
      const layer = useCanvasStore.getState().layers.find((l) => l.objectId === obj.data?.id)
      if (layer) removeLayer(layer.id)
      else fabricCanvas.remove(obj)
    })
    fabricCanvas.requestRenderAll()
    setSelectedObjectId(null)
    saveHistory()
  }, [fabricCanvas, removeLayer, setSelectedObjectId, saveHistory])

  const setLocked = useCallback(
    (locked: boolean) => {
      if (!fabricCanvas) return
      const { layers, toggleLayerLock } = useCanvasStore.getState()
      const ids = new Set(getSelectedRoots(fabricCanvas).map((o) => o.data?.id))
      if (locked) fabricCanvas.discardActiveObject()
      layers
        .filter((l) => ids.has(l.objectId) && l.locked !== locked)
        .forEach((l) => toggleLayerLock(l.id))
      saveHistory()
    },
    [fabricCanvas, saveHistory]
  )
  const lockObject = useCallback(() => setLocked(true), [setLocked])
  const unlockObject = useCallback(() => setLocked(false), [setLocked])

  return { shapeCounterRef, deleteSelectedObject, lockObject, unlockObject }
}
