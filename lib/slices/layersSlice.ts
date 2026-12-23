import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import type { CanvasStore } from '../store'
import { relinkConnectors } from '../connectors/connectors'
import { isFrame } from '../frames/frames'
import { syncContainers } from '../groups/containers'
import { getGroupMembers } from '../groups/groupEditing'
import { markDirty } from '../label/shapeLabel'
import {
  persistLayersToStorage,
  flattenLayerTree,
  nextFolderName,
  getDescendantIds,
  refreshChildren,
  syncFabricZOrder,
  sortLayersByCanvas,
  findFabricObject,
  removeFabricObject,
  getCanvasData,
} from '../storeHelpers'

// 中に別のレイヤーを入れられる種類
const CONTAINER_TYPES = new Set<Layer['type']>(['FRAME', 'GROUP', 'SECTION'])

// レイヤーツリー操作のスライス。キャンバス上の要素と、レイヤーの並び・親子関係をそろえる。
export interface LayersSlice {
  layers: Layer[]
  // レイヤーパネルの複数選択（Cmd/Shift+クリック）。単一選択時も常に同期する
  selectedLayerIds: string[]
  setSelectedLayerIds: (ids: string[]) => void
  addLayer: (layer: Layer) => void
  removeLayer: (id: string) => void
  // 複数レイヤーを一括削除（子孫含む）
  removeLayers: (ids: string[]) => void
  // 選択中レイヤーを新規フォルダにまとめる
  groupLayersIntoFolder: (layerIds: string[], name?: string) => void
  toggleLayerVisibility: (id: string) => void
  toggleLayerLock: (id: string) => void
  updateLayerName: (id: string, name: string) => void
  reorderLayers: (startIndex: number, endIndex: number) => void
  // targetIndex は、動かすレイヤーを除いた兄弟の中での位置（負の値は末尾）
  moveLayer: (layerId: string, targetParentId: string | null, targetIndex: number) => void
  toggleLayerExpanded: (id: string) => void
  createFolder: (name?: string) => void
  // canvas の重なり順に合わせてレイヤーの並びを揃える
  syncLayerOrder: () => void
  setLayers: (layers: Layer[]) => void
}

const ancestorsOf = (layers: Layer[], layer: Layer | undefined): Layer[] => {
  const parent = layer?.parentId ? layers.find((l) => l.id === layer.parentId) : undefined
  return parent ? [parent, ...ancestorsOf(layers, parent)] : []
}

const createFolderLayer = (layers: Layer[], name?: string, parentId?: string | null): Layer => {
  const id = crypto.randomUUID()
  return {
    id,
    name: name || nextFolderName(layers),
    visible: true,
    locked: false,
    objectId: id,
    type: 'FRAME',
    parentId: parentId ?? undefined,
    children: [],
    expanded: true,
  }
}

export const createLayersSlice: StateCreator<CanvasStore, [], [], LayersSlice> = (set, get) => {
  // レイヤーの変更を、いまのキャンバスの状態と一緒に保存する。
  // 重なり順・表示・ロックは canvasData 側にも入るため、書き出し直さないと再読込で巻き戻る
  const commit = (layers: Layer[], action: string) => {
    const state = get()
    const { fabricCanvas, pages, currentPageId, loadedPageId } = state
    const saved = pages.find((p) => p.id === currentPageId)?.canvasData ?? null
    // ページの読み込み中は、画面に残っている前のページの内容を保存しない
    const isLoaded = !loadedPageId || loadedPageId === currentPageId
    const canvasData = isLoaded ? getCanvasData(fabricCanvas, saved) : saved
    set(persistLayersToStorage(state, layers, canvasData, action))
    get().scheduleHistory()
  }

  // レイヤーの並びと親子関係に合わせて、キャンバスの要素を出し入れし、重なり順をそろえる
  const rearrange = (layers: Layer[], action: string) => {
    const canvas = get().fabricCanvas
    let next = flattenLayerTree(layers)
    if (canvas) {
      next = syncContainers(canvas, next)
      syncFabricZOrder(canvas, next)
      canvas.renderAll()
    }
    set({ layers: refreshChildren(next) })
    get().settleFrames()
    commit(get().layers, action)
  }

  const deselectHidden = (canvas: fabric.Canvas, objects: fabric.Object[]) => {
    const active = canvas.getActiveObject()
    if (active && objects.some((o) => o === active || o.group === active)) {
      canvas.discardActiveObject()
    }
  }

  // レイヤーとその子孫に、キャンバス上の要素への変更をまとめて行う
  const updateBranch = (
    id: string,
    patch: Partial<Layer>,
    apply: (obj: fabric.Object) => void,
    isDeselected: boolean,
    action: string
  ) => {
    const { fabricCanvas: canvas, layers } = get()
    const ids = new Set([id, ...getDescendantIds(id, layers)])
    if (canvas) {
      const objects = layers
        .filter((l) => ids.has(l.id))
        .flatMap((l) => findFabricObject(canvas, l.objectId) ?? [])
      if (isDeselected) deselectHidden(canvas, objects)
      objects.forEach((obj) => {
        apply(obj)
        markDirty(obj)
      })
      canvas.renderAll()
    }
    commit(
      layers.map((l) => (ids.has(l.id) ? { ...l, ...patch } : l)),
      action
    )
  }

  const canContain = (layers: Layer[], parent: Layer | undefined, layer: Layer): boolean => {
    if (!parent || !CONTAINER_TYPES.has(parent.type)) return false
    const inside = new Set([layer.id, ...getDescendantIds(layer.id, layers)])
    if (inside.has(parent.id)) return false
    // フレームは、グループや別のフレームの中には入れない
    const hasFrame = layers.some((l) => inside.has(l.id) && l.type === 'SECTION')
    return !hasFrame || [parent, ...ancestorsOf(layers, parent)].every((l) => l.type === 'FRAME')
  }

  return {
    layers: [],
    selectedLayerIds: [],
    setSelectedLayerIds: (ids) => set({ selectedLayerIds: ids }),
    // 新規オブジェクトは最前面に置かれるため、パネルでも先頭に追加する
    addLayer: (layer) => commit([layer, ...get().layers], 'layer addition'),
    removeLayer: (id) => get().removeLayers([id]),
    removeLayers: (ids) => {
      const { fabricCanvas: canvas, layers, selectedObjectId } = get()
      if (ids.length === 0) return
      const removed = new Set(ids.flatMap((id) => [id, ...getDescendantIds(id, layers)]))
      const targets = layers.filter((l) => removed.has(l.id))
      const objectIds = new Set(targets.map((l) => l.objectId))
      let rest = layers.filter((l) => !removed.has(l.id))
      if (canvas) {
        // 削除前にactiveを破棄し、stale な activeSelection を残さない
        canvas.discardActiveObject()
        targets
          .filter((l) => l.type !== 'FRAME')
          .forEach((l) => removeFabricObject(canvas, l.objectId))
        relinkConnectors(canvas, objectIds)
        // 中身が無くなって消えたグループは、レイヤーも残さない
        const { openGroupIds } = get()
        rest = rest.filter(
          (l) =>
            l.type !== 'GROUP' ||
            openGroupIds.includes(l.objectId) ||
            !!findFabricObject(canvas, l.objectId)
        )
        canvas.renderAll()
      }
      set({
        layers: refreshChildren(rest),
        selectedLayerIds: [],
        ...(selectedObjectId &&
          objectIds.has(selectedObjectId) && { selectedObjectId: null, selectedObjectProps: null }),
      })
      while (canvas && get().openGroupIds.length > 0 && getGroupMembers(canvas).length === 0) {
        get().exitGroup()
      }
      get().settleFrames()
      commit(get().layers, 'layer removal')
    },
    toggleLayerVisibility: (id) => {
      const layer = get().layers.find((l) => l.id === id)
      if (!layer) return
      const visible = !layer.visible
      updateBranch(id, { visible }, (obj) => (obj.visible = visible), !visible, 'visibility')
    },
    toggleLayerLock: (id) => {
      const layer = get().layers.find((l) => l.id === id)
      if (!layer) return
      const locked = !layer.locked
      const lock = (obj: fabric.Object) =>
        obj.set({
          lockMovementX: locked,
          lockMovementY: locked,
          lockRotation: locked || isFrame(obj),
          lockScalingX: locked,
          lockScalingY: locked,
          hasControls: !locked,
          selectable: !locked,
          evented: !locked,
        })
      updateBranch(id, { locked }, lock, locked, 'lock')
    },
    updateLayerName: (id, name) => {
      const { layers } = get()
      const layer = layers.find((l) => l.id === id)
      if (!layer) return
      if (layer.type === 'SECTION') get().renameFrame(layer.objectId, name)
      commit(
        layers.map((l) => (l === layer ? { ...l, name, isAutoNamed: false } : l)),
        'layer name change'
      )
    },
    reorderLayers: (startIndex, endIndex) => {
      const next = [...get().layers]
      const [moved] = next.splice(startIndex, 1)
      if (!moved) return
      next.splice(endIndex, 0, moved)
      rearrange(next, 'layer reorder')
    },
    moveLayer: (layerId, targetParentId, targetIndex) => {
      get().exitAllGroups()
      const { layers } = get()
      const layer = layers.find((l) => l.id === layerId)
      if (!layer) return
      const parent = layers.find((l) => l.id === targetParentId)
      if (targetParentId && !canContain(layers, parent, layer)) return
      const rest = layers.filter((l) => l !== layer)
      const siblings = rest.filter((l) => (l.parentId ?? null) === targetParentId)
      const next = targetIndex < 0 ? undefined : siblings[targetIndex]
      rest.splice(next ? rest.indexOf(next) : rest.length, 0, {
        ...layer,
        parentId: targetParentId ?? undefined,
      })
      rearrange(
        rest.map((l) => (l === parent ? { ...l, expanded: true } : l)),
        'layer move'
      )
    },
    // 開閉は見た目だけの状態なので、取り消しの対象にしない
    toggleLayerExpanded: (id) =>
      set((state) =>
        persistLayersToStorage(
          state,
          state.layers.map((l) => (l.id === id ? { ...l, expanded: !(l.expanded ?? true) } : l)),
          undefined,
          'layer expanded state'
        )
      ),
    createFolder: (name) => {
      const { layers } = get()
      commit([createFolderLayer(layers, name), ...layers], 'folder creation')
    },
    groupLayersIntoFolder: (layerIds, name) => {
      get().exitAllGroups()
      const { layers } = get()
      const picked = new Set(layerIds)
      // 別の選択レイヤーの子孫は親ごと移動されるので除外（二重移動防止）
      const targets = layers.filter(
        (l) => picked.has(l.id) && !ancestorsOf(layers, l).some((a) => picked.has(a.id))
      )
      if (targets.length === 0) return
      // フォルダは、いちばん手前の選択レイヤーと同じ階層に置く
      const parent = layers.find((l) => l.id === targets[0].parentId)
      const isAllowed = !parent || targets.every((l) => canContain(layers, parent, l))
      const folder = createFolderLayer(layers, name, isAllowed ? parent?.id : null)
      const moved = new Set(targets)
      const next = layers.map((l) => (moved.has(l) ? { ...l, parentId: folder.id } : l))
      next.splice(layers.indexOf(targets[0]), 0, folder)
      rearrange(next, 'group into folder')
      set({ selectedLayerIds: [folder.id], selectedObjectId: folder.id })
    },
    syncLayerOrder: () => {
      const { fabricCanvas, layers } = get()
      if (fabricCanvas) set({ layers: sortLayersByCanvas(fabricCanvas, layers) })
    },
    setLayers: (layers) => {
      // 重複排除：同じidを持つレイヤーを削除
      const seenIds = new Set<string>()
      const uniqueLayers = layers.filter((layer) => {
        if (seenIds.has(layer.id)) {
          return false
        }
        seenIds.add(layer.id)
        return true
      })
      set({ layers: uniqueLayers })
    },
  }
}
