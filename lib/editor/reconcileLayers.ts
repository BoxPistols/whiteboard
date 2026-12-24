import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { indexObjects } from '../groups/containers'
import { createLayersFor } from './layerFactory'
import { applyLock } from './lock'
import { nodeTypeOf } from './nodeType'

// 読み込んだ内容とレイヤーの食い違いを直す。要素の無いレイヤーは外し、レイヤーの無い要素には作り、
// 選択やロックの状態はレイヤーに合わせる（以前の版の右クリックのロックは、要素だけに記録されている。描画中に保存された古いデータでは、選べないままのことがある）
export const reconcileLayers = (canvas: fabric.StaticCanvas, layers: Layer[]): Layer[] => {
  const index = indexObjects(canvas)
  const kept = layers
    .filter((l) => l.type === 'FRAME' || index.has(l.objectId))
    .map((l) => {
      // 以前の版では、矢印が「ペンの線」として記録されていた
      const obj = index.get(l.objectId)
      const type = obj ? nodeTypeOf(obj) : l.type
      const locked = l.locked || !!obj?.lockMovementX
      return type === l.type && locked === l.locked ? l : { ...l, type, locked }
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
