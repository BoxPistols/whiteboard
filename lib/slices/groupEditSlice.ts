import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import { editScopeOf } from '../components/editScope'
import { closeGroup, getOpenGroupIds, isInOpenGroup, openGroup } from '../groups/groupEditing'
import { selectObjects } from '../editor/objectGraph'
import { frameLayerIdFor } from '../frames/frames'

// グループの中に入って、子の要素を直接編集するためのスライス。
export interface GroupEditSlice {
  // 開いているグループの要素ID（外側から順）
  openGroupIds: string[]
  enterGroup: (group: fabric.Object) => fabric.Object[]
  exitGroup: (options?: { select?: boolean }) => void
  exitAllGroups: () => void
  // 要素が直接操作できる状態になるよう、親のグループを順に開いて要素を返す
  revealObject: (objectId: string) => fabric.Object | null
}

const isOpenable = (obj: fabric.Object): obj is fabric.Group =>
  obj.type === 'group' && obj.data?.type !== 'instance' && obj.selectable !== false

export const createGroupEditSlice: StateCreator<CanvasStore, [], [], GroupEditSlice> = (
  set,
  get
) => ({
  openGroupIds: [],
  enterGroup: (group) => {
    const { fabricCanvas: canvas, layers } = get()
    if (!canvas || !isOpenable(group)) return []
    const children = openGroup(canvas, group)
    // 選択できるかどうかは、レイヤーのロック状態に合わせる
    const locked = new Set(layers.filter((l) => l.locked).map((l) => l.objectId))
    children.forEach((child) => {
      const isFree = !locked.has(child.data?.id ?? '')
      child.set({ selectable: isFree, evented: isFree })
    })
    set({ openGroupIds: getOpenGroupIds(canvas) })
    canvas.requestRenderAll()
    return children
  },
  exitGroup: ({ select = false } = {}) => {
    const canvas = get().fabricCanvas
    const closed = canvas && closeGroup(canvas)
    if (!canvas || !closed) return
    const { id, group } = closed
    if (!group) set((s) => ({ layers: s.layers.filter((l) => l.objectId !== id) }))
    set({ openGroupIds: getOpenGroupIds(canvas) })
    get().syncLayerOrder()
    // 傾いたグループは、閉じると外側の大きさが変わる
    get().settleFrames()
    if (group && select) selectObjects(canvas, [group])
    canvas.requestRenderAll()
  },
  exitAllGroups: () => {
    while (get().openGroupIds.length > 0) {
      const before = get().openGroupIds.length
      get().exitGroup()
      if (get().openGroupIds.length === before) {
        set({ openGroupIds: [] })
        return
      }
    }
  },
  revealObject: (objectId) => {
    const { fabricCanvas: canvas, layers } = get()
    if (!canvas) return null
    const chain: string[] = []
    let layer = layers.find((l) => l.objectId === objectId)
    while (layer?.parentId) {
      const { parentId }: { parentId?: string | null } = layer
      layer = layers.find((l) => l.id === parentId)
      if (layer?.type === 'GROUP') chain.unshift(layer.objectId)
    }
    const isAlongPath = () => get().openGroupIds.every((id, i) => chain[i] === id)
    while (get().openGroupIds.length > 0 && !isAlongPath()) get().exitGroup()
    chain.slice(get().openGroupIds.length).forEach((id) => {
      const group = canvas.getObjects().find((o) => o.data?.id === id)
      if (group) get().enterGroup(group)
    })
    const target = canvas.getObjects().find((o) => o.data?.id === objectId)
    // 部品の編集中は、編集していない要素を選べない
    return target && isInOpenGroup(canvas, target) ? target : null
  },
})

// 新しく置いた要素の親になるレイヤー。グループを開いていればその中、フレームの上ならそのフレーム
export const parentIdFor = (state: CanvasStore, obj: fabric.Object): string | null => {
  const { fabricCanvas: canvas, layers, openGroupIds, componentEdit } = state
  const openId = openGroupIds[openGroupIds.length - 1]
  if (openId) return layers.find((l) => l.objectId === openId)?.id ?? null
  // 部品の編集中に足した要素は、その部品の中身になるため、部品の外のフレームには入れない
  return canvas && frameLayerIdFor(canvas, layers, obj, editScopeOf(componentEdit))
}
