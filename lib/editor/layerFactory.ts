import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import type { ComponentDefinition } from '../components/componentTypes'
import { componentNameOf } from '../components/instanceNames'
import { nodeTypeOf } from './nodeType'
import { autoLayerName } from './layerNames'

interface LayerOptions {
  name?: string
  parentId?: string | null
  // 自動の名前が重ならないよう、すでにあるレイヤーを渡す
  existing?: Layer[]
  // 部品の中にあった部品を、元の部品の名前で呼べるようにする
  components?: ComponentDefinition[]
}

const isLocked = (obj: fabric.Object): boolean =>
  obj.selectable === false && obj.lockMovementX === true

// 部品の中身が持っていた名前。ボードではレイヤーの方が名前を持つため、要素からは外す
const takeOwnName = (obj: fabric.Object): string | undefined => {
  if (nodeTypeOf(obj) === 'SECTION') return undefined
  const { name, ...data } = obj.data ?? {}
  if (name) obj.data = data
  return name
}

// オブジェクト（グループなら子孫も）に対応するレイヤーを作る
export const createLayersFor = (obj: fabric.Object, options: LayerOptions = {}): Layer[] => {
  const { existing = [], components = [] } = options
  const id = obj.data?.id ?? crypto.randomUUID()
  if (!obj.data?.id) obj.data = { ...obj.data, id }
  const ownName = takeOwnName(obj)
  const name = options.name ?? ownName ?? componentNameOf(obj.data, components)
  const layer: Layer = {
    id,
    name: name ?? autoLayerName(obj, existing),
    visible: obj.visible !== false,
    locked: isLocked(obj),
    objectId: id,
    type: nodeTypeOf(obj),
    parentId: options.parentId ?? undefined,
    isAutoNamed: name === undefined,
  }
  // インスタンスの中身は元コンポーネントが管理するため、レイヤーには展開しない
  if (obj.type !== 'group' || obj.data?.type === 'instance') return [layer]
  const children = (obj as fabric.Group)
    .getObjects()
    .reduce<
      Layer[]
    >((made, child) => [...createLayersFor(child, { parentId: id, existing: [...existing, layer, ...made], components }), ...made], [])
  layer.children = children.filter((c) => c.parentId === id).map((c) => c.id)
  layer.expanded = true
  return [layer, ...children]
}
