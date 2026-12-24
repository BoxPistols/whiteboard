import type { fabric } from 'fabric'

// 図形の中の文字は、同じ場所に重ねた入力欄で編集する。その入力欄から元の図形を引くための対応表
const owners = new WeakMap<fabric.Object, fabric.Object>()

export const setEditingOwner = (editor: fabric.Object, owner: fabric.Object): void => {
  owners.set(editor, owner)
}

export const getEditingOwner = (obj: fabric.Object | null | undefined): fabric.Object | null =>
  (obj && owners.get(obj)) ?? null

// 操作の対象になっている要素。文字の入力欄が選ばれている間は、その持ち主の図形を返す
export const getActiveTarget = (canvas: fabric.Canvas | null | undefined): fabric.Object | null => {
  const active = canvas?.getActiveObject() ?? null
  return getEditingOwner(active) ?? active
}
