import type { Layer } from '@/types'
import { revealBox } from '../canvas/viewport'
import { getSceneBox, unionBoxes } from '../geometry/absolute'
import { isInOpenGroup } from '../groups/groupEditing'
import { useCanvasStore } from '../store'
import { selectObjects } from './objectGraph'

// フォルダはボードに実体を持たないため、中身の要素に置き換える
export const toObjectIds = (layers: Layer[], ids: string[]): string[] =>
  layers
    .filter((l) => ids.includes(l.id))
    .flatMap((l) =>
      l.type === 'FRAME'
        ? toObjectIds(
            layers,
            layers.filter((child) => child.parentId === l.id).map((child) => child.id)
          )
        : [l.objectId]
    )

// レイヤーで選んだものを、ボードでも選択する。
// グループの中にあれば開き、画面の外にあれば見える位置まで画面を動かす
export const selectLayers = (ids: string[]): void => {
  const {
    fabricCanvas: canvas,
    layers,
    revealObject,
    setSelectedLayerIds,
  } = useCanvasStore.getState()
  if (canvas) {
    const objectIds = toObjectIds(layers, ids)
    if (objectIds.length > 0) revealObject(objectIds[0])
    const wanted = new Set(objectIds)
    const targets = canvas
      .getObjects()
      .filter((o) => o.data?.id && wanted.has(o.data.id) && isInOpenGroup(canvas, o))
    // ロック中のものも、1つだけなら設定を見られるように選ぶ（つまみは出ない）
    if (targets.length === 1) canvas.setActiveObject(targets[0])
    else selectObjects(canvas, targets)
    if (targets.length > 0) revealBox(canvas, unionBoxes(targets.map(getSceneBox)))
    canvas.requestRenderAll()
  }
  // 別々のグループにあるものなど、ボードで同時に選べないレイヤーも、一覧では選んだままにする
  setSelectedLayerIds(ids)
}
