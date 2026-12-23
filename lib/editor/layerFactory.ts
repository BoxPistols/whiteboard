import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { nodeTypeOf } from './nodeType'
import { autoLayerName } from './layerNames'

interface LayerOptions {
  name?: string
  parentId?: string | null
  // 自動の名前が重ならないよう、すでにあるレイヤーを渡す
  existing?: Layer[]
}

const isLocked = (obj: fabric.Object): boolean =>
  obj.selectable === false && obj.lockMovementX === true

// オブジェクト（グループなら子孫も）に対応するレイヤーを作る
export const createLayersFor = (obj: fabric.Object, options: LayerOptions = {}): Layer[] => {
  const { existing = [] } = options
  const id = obj.data?.id ?? crypto.randomUUID()
  if (!obj.data?.id) obj.data = { ...obj.data, id }
  const layer: Layer = {
    id,
    name: options.name ?? autoLayerName(obj, existing),
    visible: obj.visible !== false,
    locked: isLocked(obj),
    objectId: id,
    type: nodeTypeOf(obj),
    parentId: options.parentId ?? undefined,
    isAutoNamed: options.name === undefined,
  }
  // インスタンスの中身は元コンポーネントが管理するため、レイヤーには展開しない
  if (obj.type !== 'group' || obj.data?.type === 'instance') return [layer]
  const children = (obj as fabric.Group)
    .getObjects()
    .reduce<
      Layer[]
    >((made, child) => [...createLayersFor(child, { parentId: id, existing: [...existing, layer, ...made] }), ...made], [])
  layer.children = children.filter((c) => c.parentId === id).map((c) => c.id)
  layer.expanded = true
  return [layer, ...children]
}
