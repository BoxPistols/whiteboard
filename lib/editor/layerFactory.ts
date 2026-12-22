import type { fabric } from 'fabric'
import type { Layer, NodeType } from '@/types'
import { isArrowObject } from '../geometry/linear'
import { EDITOR_LABELS } from './labels'

export const nodeTypeOf = (obj: fabric.Object): NodeType => {
  if (obj.data?.type === 'instance') return 'INSTANCE'
  if (obj.data?.type === 'sticky') return 'STICKY'
  if (isArrowObject(obj)) return 'ARROW'
  switch (obj.type) {
    case 'rect':
      return 'RECTANGLE'
    case 'circle':
    case 'ellipse':
      return 'ELLIPSE'
    case 'line':
      return 'LINE'
    case 'i-text':
    case 'text':
    case 'textbox':
      return 'TEXT'
    case 'group':
      return 'GROUP'
    default:
      return 'VECTOR'
  }
}

export const defaultLayerName = (obj: fabric.Object): string => {
  const text = (obj as fabric.IText).text
  if (text) return text.split('\n')[0].slice(0, 24) || EDITOR_LABELS.text
  return obj.type === 'group' ? EDITOR_LABELS.group : nodeTypeOf(obj).toLowerCase()
}

// オブジェクト（グループなら子孫も）に対応するレイヤーを作る。付箋の本文は背景に含める
export const createLayersFor = (
  obj: fabric.Object,
  options: { name?: string; parentId?: string | null } = {}
): Layer[] => {
  if (obj.data?.stickyRole === 'text') return []
  const id = obj.data?.id ?? crypto.randomUUID()
  if (!obj.data?.id) obj.data = { ...obj.data, id }
  const layer: Layer = {
    id,
    name: options.name ?? defaultLayerName(obj),
    visible: obj.visible !== false,
    locked: false,
    objectId: id,
    type: nodeTypeOf(obj),
    parentId: options.parentId ?? undefined,
  }
  // インスタンスの中身は元コンポーネントが管理するため、レイヤーには展開しない
  if (obj.type !== 'group' || obj.data?.type === 'instance') return [layer]
  const children = (obj as fabric.Group)
    .getObjects()
    .flatMap((child) => createLayersFor(child, { parentId: id }))
  layer.children = children.filter((c) => c.parentId === id).map((c) => c.id)
  layer.expanded = true
  return [layer, ...children]
}
