import { fabric } from 'fabric'
import type { Layer } from '@/types'
import { refitGroupInPlace } from '../geometry/resize'
import { markDirty } from '../label/shapeLabel'

interface GroupInternals {
  _objects: fabric.Object[]
}
const partsOf = (group: fabric.Object) => group as unknown as GroupInternals

export const parentGroupOf = (obj: fabric.Object): fabric.Group | null =>
  obj.group?.type === 'group' ? (obj.group as fabric.Group) : null

// 中身が変わったグループから外側へ順に、見た目を動かさず寸法を合わせ直す
export const refitAncestors = (group: fabric.Object | null | undefined): void => {
  let current = group
  while (current?.type === 'group') {
    refitGroupInPlace(current)
    markDirty(current)
    current = current.group
  }
}

// グループの子を、見た目の位置を保ったままグループの外へ出す（canvas への追加は呼び出し側で行う）
export const releaseFromGroup = (canvas: fabric.Canvas, obj: fabric.Object): void => {
  const group = parentGroupOf(obj)
  if (!group) return
  const matrix = obj.calcTransformMatrix() as number[]
  group.remove(obj)
  delete obj.group
  fabric.util.applyTransformToObject(obj, matrix)
  obj.setCoords()
  // 空になったグループは残さない
  if (group.getObjects().length > 0) refitAncestors(group)
  else if (parentGroupOf(group)) releaseFromGroup(canvas, group)
  else canvas.remove(group)
}

const insertIntoGroup = (group: fabric.Group, obj: fabric.Object): void => {
  const inverse = fabric.util.invertTransform(group.calcTransformMatrix() as number[])
  const matrix = fabric.util.multiplyTransformMatrices(
    inverse,
    obj.calcTransformMatrix() as number[]
  )
  fabric.util.applyTransformToObject(obj, matrix)
  partsOf(group)._objects.push(obj)
  obj.group = group
  refitAncestors(group)
}

const nearestGroupId = (layer: Layer, byId: Map<string, Layer>): string | null => {
  let parent = layer.parentId ? byId.get(layer.parentId) : undefined
  while (parent) {
    if (parent.type === 'GROUP') return parent.objectId
    parent = parent.parentId ? byId.get(parent.parentId) : undefined
  }
  return null
}

const indexObjects = (canvas: fabric.StaticCanvas): Map<string, fabric.Object> => {
  const index = new Map<string, fabric.Object>()
  const visit = (obj: fabric.Object) => {
    if (obj.data?.id) index.set(obj.data.id, obj)
    if (obj.type === 'group' && obj.data?.type !== 'instance') {
      ;(obj as fabric.Group).getObjects().forEach(visit)
    }
  }
  canvas.getObjects().forEach(visit)
  return index
}

// グループの中の重なり順を、レイヤーの並び（先頭が最前面）に合わせる
const syncGroupOrder = (index: Map<string, fabric.Object>, layers: Layer[]): void => {
  const rank = new Map(layers.map((l, i) => [l.objectId, i]))
  layers.forEach((l) => {
    const group = l.type === 'GROUP' ? index.get(l.objectId) : undefined
    if (group?.type !== 'group') return
    const parts = partsOf(group)
    const rankOf = (o: fabric.Object) => rank.get(o.data?.id ?? '') ?? Infinity
    parts._objects = [...parts._objects].sort((a, b) => rankOf(b) - rankOf(a))
    markDirty(group)
  })
}

// レイヤーの親子関係に合わせて、要素を実際のグループへ出し入れする。空になったグループのレイヤーは除いて返す
export const syncContainers = (canvas: fabric.Canvas, layers: Layer[]): Layer[] => {
  const byId = new Map(layers.map((l) => [l.id, l]))
  const index = indexObjects(canvas)
  const removed = new Set<string>()
  layers.forEach((layer) => {
    const obj = index.get(layer.objectId)
    if (!obj) return
    const wanted = nearestGroupId(layer, byId)
    const current = parentGroupOf(obj)
    if ((current?.data?.id ?? null) === wanted) return
    const target = wanted ? index.get(wanted) : null
    if (wanted && target?.type !== 'group') return
    if (current) releaseFromGroup(canvas, obj)
    else canvas.remove(obj)
    if (target) insertIntoGroup(target as fabric.Group, obj)
    else canvas.add(obj)
  })
  if (layers.some((l) => l.type === 'GROUP')) {
    syncGroupOrder(index, layers)
    const alive = indexObjects(canvas)
    layers.forEach((l) => {
      if (l.type === 'GROUP' && index.has(l.objectId) && !alive.has(l.objectId)) removed.add(l.id)
    })
  }
  return removed.size > 0 ? layers.filter((l) => !removed.has(l.id)) : layers
}
