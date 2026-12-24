import type { fabric } from 'fabric'

// グループの中の要素。グループでなければ空
export const childObjectsOf = (obj: fabric.Object): fabric.Object[] =>
  obj.type === 'group' ? (obj as fabric.Group).getObjects() : []

export const idSetOf = (objects: fabric.Object[]): Set<string> =>
  new Set(objects.flatMap((o) => o.data?.id ?? []))
