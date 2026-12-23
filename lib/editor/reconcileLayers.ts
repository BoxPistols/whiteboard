import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { isInstance } from '../components/nodePaths'
import { isFrame } from '../frames/frames'
import { createLayersFor } from './layerFactory'
import { nodeTypeOf } from './nodeType'

const indexObjects = (canvas: fabric.StaticCanvas): Map<string, fabric.Object> => {
  const index = new Map<string, fabric.Object>()
  const visit = (obj: fabric.Object) => {
    if (obj.data?.id) index.set(obj.data.id, obj)
    if (obj.type === 'group' && !isInstance(obj)) (obj as fabric.Group).getObjects().forEach(visit)
  }
  canvas.getObjects().forEach(visit)
  return index
}

const applyLock = (obj: fabric.Object, isLocked: boolean): void => {
  obj.set({
    selectable: !isLocked,
    evented: !isLocked,
    hasControls: !isLocked,
    lockMovementX: isLocked,
    lockMovementY: isLocked,
    lockScalingX: isLocked,
    lockScalingY: isLocked,
    lockRotation: isLocked || isFrame(obj),
  })
}

// 読み込んだ内容とレイヤーの食い違いを直す。要素の無いレイヤーは外し、レイヤーの無い要素には作り、
// 選択やロックの状態はレイヤーに合わせる（描画中に保存された古いデータでは、選べないままのことがある）
export const reconcileLayers = (canvas: fabric.StaticCanvas, layers: Layer[]): Layer[] => {
  const index = indexObjects(canvas)
  const kept = layers
    .filter((l) => l.type === 'FRAME' || index.has(l.objectId))
    .map((l) => {
      // 以前の版では、矢印が「ペンの線」として記録されていた
      const obj = index.get(l.objectId)
      const type = obj ? nodeTypeOf(obj) : l.type
      return type === l.type ? l : { ...l, type }
    })
  const known = new Set(kept.map((l) => l.objectId))
  const created = canvas
    .getObjects()
    .filter((o) => !known.has(o.data?.id ?? ''))
    .reduce<Layer[]>(
      (made, obj) => [...createLayersFor(obj, { existing: [...kept, ...made] }), ...made],
      []
    )
  const all = [...created, ...kept]
  all.forEach((l) => {
    const obj = index.get(l.objectId)
    if (obj) applyLock(obj, l.locked)
  })
  return all
}
