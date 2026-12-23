import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import type { CanvasStore } from '../store'
import { relinkConnectors } from '../connectors/connectors'
import { tidyStack } from '../editor/boardStack'
import {
  canContain,
  childrenOf,
  getLayerTree,
  isExpanded,
  parentOf,
  pickOutermost,
} from '../editor/layerTree'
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

// レイヤーツリー操作のスライス。キャンバス上の要素と、レイヤーの並び・親子関係をそろえる。
export interface LayersSlice {
  layers: Layer[]
  // レイヤーパネルの複数選択（Cmd/Shift+クリック）。単一選択時も常に同期する
  selectedLayerIds: string[]
  setSelectedLayerIds: (ids: string[]) => void
  addLayer: (layer: Layer) => void
  // 複数レイヤーを一括削除（子孫含む）
  removeLayers: (ids: string[]) => void
  // 選択中レイヤーを新規フォルダにまとめる
  groupLayersIntoFolder: (layerIds: string[], name?: string) => void
  // フォルダをなくし、中身を同じ並びのまま外へ出す
  dissolveFolder: (id: string) => void
  toggleLayerVisibility: (id: string) => void
  toggleLayerLock: (id: string) => void
  // 複数のレイヤーを、いまの状態によらず、中身も含めて同じ状態にそろえる
  setLayersVisible: (ids: string[], visible: boolean) => void
  setLayersLocked: (ids: string[], locked: boolean) => void
  updateLayerName: (id: string, name: string) => void
  // 複数のレイヤーを、いまの並びのまま続けて置く。1つでも入れられなければ何もしない。
  // targetIndex は、動かすレイヤーを除いた兄弟の中での位置（負の値は末尾）
  moveLayers: (ids: string[], targetParentId: string | null, targetIndex: number) => void
  toggleLayerExpanded: (id: string) => void
  setLayersExpanded: (ids: string[], expanded: boolean) => void
  createFolder: (name?: string) => void
  // ボードの重なりと一覧の並びをそろえる。entered には、いま足した・入れ物に入れた要素を渡す
  syncLayerOrder: (entered?: fabric.Object[]) => void
  setLayers: (layers: Layer[]) => void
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

// 変わらないレイヤーは同じ参照のまま返す（何も変えなかったときに、履歴を増やさないため）
const withParent = (layer: Layer, parentId: string | null): Layer =>
  (layer.parentId ?? null) === parentId ? layer : { ...layer, parentId: parentId ?? undefined }

const withExpanded = (layer: Layer, expanded: boolean): Layer =>
  isExpanded(layer) === expanded ? layer : { ...layer, expanded }

const withVisible = (layer: Layer, visible: boolean): Layer =>
  layer.visible === visible ? layer : { ...layer, visible }

const withLocked = (layer: Layer, locked: boolean): Layer =>
  layer.locked === locked ? layer : { ...layer, locked }

export const createLayersSlice: StateCreator<CanvasStore, [], [], LayersSlice> = (set, get) => {
  // ページの読み込み中は、前のページの内容が画面に残っているため、開こうとしているページには書かない
  const isPageLoaded = (): boolean => {
    const { loadedPageId, currentPageId } = get()
    return !loadedPageId || loadedPageId === currentPageId
  }

  // レイヤーの変更を、いまのキャンバスの状態と一緒に保存する。
  // 重なり順・表示・ロックは canvasData 側にも入るため、書き出し直さないと再読込で巻き戻る
  const commit = (layers: Layer[], action: string) => {
    if (!isPageLoaded()) {
      set({ layers })
      return
    }
    const state = get()
    const { fabricCanvas, pages, currentPageId } = state
    const saved = pages.find((p) => p.id === currentPageId)?.canvasData ?? null
    set(persistLayersToStorage(state, layers, getCanvasData(fabricCanvas, saved), action))
    get().scheduleHistory()
  }

  // レイヤーの並びと親子関係に合わせて、キャンバスの要素を出し入れし、重なり順をそろえる
  const rearrange = (layers: Layer[], action: string) => {
    const canvas = get().fabricCanvas
    let next = flattenLayerTree(layers)
    if (canvas) {
      // 複数選択の枠の中では位置が枠からの相対になるため、外してから出し入れする
      canvas.discardActiveObject()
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
  const updateBranches = (
    rootIds: string[],
    update: (layer: Layer) => Layer,
    apply: (obj: fabric.Object) => void,
    isDeselected: boolean,
    action: string
  ) => {
    const idsIn = (layers: Layer[]) =>
      new Set(rootIds.flatMap((id) => [id, ...getDescendantIds(id, layers)]))
    // 開いているグループは、ボードには中身しか無い。グループ自体にも当たるよう、先に閉じる
    const { openGroupIds } = get()
    const targets = idsIn(get().layers)
    const isOpenTarget = (l: Layer) => targets.has(l.id) && openGroupIds.includes(l.objectId)
    if (get().layers.some(isOpenTarget)) get().exitAllGroups()
    const { fabricCanvas: canvas, layers } = get()
    const ids = idsIn(layers)
    if (canvas) {
      const objects = layers
        .filter((l) => ids.has(l.id))
        .flatMap((l) => findFabricObject(canvas, l.objectId) ?? [])
      if (isDeselected) deselectHidden(canvas, objects)
      objects.forEach((obj) => {
        apply(obj)
        markDirty(obj)
      })
      // 隠した要素は、自動で並べるフレームの中で場所を取らない
      get().settleFrames()
      canvas.renderAll()
    }
    commit(
      layers.map((l) => (ids.has(l.id) ? update(l) : l)),
      action
    )
  }

  return {
    layers: [],
    selectedLayerIds: [],
    setSelectedLayerIds: (ids) => set({ selectedLayerIds: ids }),
    // 新規オブジェクトは最前面に置かれるため、パネルでも先頭に追加する
    addLayer: (layer) => commit([layer, ...get().layers], 'layer addition'),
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
      if (layer) get().setLayersVisible([id], !layer.visible)
    },
    toggleLayerLock: (id) => {
      const layer = get().layers.find((l) => l.id === id)
      if (layer) get().setLayersLocked([id], !layer.locked)
    },
    setLayersVisible: (ids, visible) =>
      updateBranches(
        ids,
        (l) => withVisible(l, visible),
        (obj) => (obj.visible = visible),
        !visible,
        'visibility'
      ),
    setLayersLocked: (ids, locked) => {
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
      updateBranches(ids, (l) => withLocked(l, locked), lock, locked, 'lock')
    },
    updateLayerName: (id, name) => {
      const { layers } = get()
      const layer = layers.find((l) => l.id === id)
      // 同じ名前なら、取り消しの記録も、文字に合わせて付けた名前の扱いも変えない
      if (!layer || layer.name === name) return
      if (layer.type === 'SECTION') get().renameFrame(layer.objectId, name)
      commit(
        layers.map((l) => (l === layer ? { ...l, name, isAutoNamed: false } : l)),
        'layer name change'
      )
    },
    moveLayers: (ids, targetParentId, targetIndex) => {
      get().exitAllGroups()
      const { layers } = get()
      const tree = getLayerTree(layers)
      const moved = pickOutermost(tree, ids)
      const parent = targetParentId ? tree.byId.get(targetParentId) : undefined
      if (moved.length === 0) return
      if (targetParentId && !moved.every((l) => canContain(tree, parent, l))) return
      const isStaying = (l: Layer) => !moved.includes(l)
      const rest = layers.filter(isStaying)
      const siblings = childrenOf(tree, targetParentId).filter(isStaying)
      const next = targetIndex < 0 ? undefined : siblings[targetIndex]
      rest.splice(
        next ? rest.indexOf(next) : rest.length,
        0,
        ...moved.map((l) => withParent(l, targetParentId))
      )
      rearrange(
        rest.map((l) => (l === parent ? withExpanded(l, true) : l)),
        'layer move'
      )
    },
    toggleLayerExpanded: (id) => {
      const layer = get().layers.find((l) => l.id === id)
      if (layer) get().setLayersExpanded([id], !isExpanded(layer))
    },
    // 開閉は見た目だけの状態なので、取り消しで戻らないよう、記録済みの状態にも反映する
    setLayersExpanded: (ids, expanded) =>
      set((state) => {
        const known = [state.layers, ...state.history.map((s) => s.layers)].flat()
        const changed = new Map(
          known.filter((l) => ids.includes(l.id)).map((l) => [l, withExpanded(l, expanded)])
        )
        const apply = (layers: Layer[]) => layers.map((l) => changed.get(l) ?? l)
        const layers = apply(state.layers)
        return {
          ...(isPageLoaded()
            ? persistLayersToStorage(state, layers, undefined, 'layer expanded state')
            : { layers }),
          history: state.history.map((s) => ({ ...s, layers: apply(s.layers) })),
        }
      }),
    createFolder: (name) => {
      const { layers } = get()
      commit([createFolderLayer(layers, name), ...layers], 'folder creation')
    },
    groupLayersIntoFolder: (layerIds, name) => {
      get().exitAllGroups()
      const { layers } = get()
      const tree = getLayerTree(layers)
      const targets = pickOutermost(tree, layerIds)
      if (targets.length === 0) return
      // フォルダは、いちばん手前の選択レイヤーと同じ階層に置く
      const parent = parentOf(tree, targets[0])
      const isAllowed = !parent || targets.every((l) => canContain(tree, parent, l))
      const folder = createFolderLayer(layers, name, isAllowed ? parent?.id : null)
      const moved = new Set(targets)
      const next = layers.map((l) => (moved.has(l) ? withParent(l, folder.id) : l))
      next.splice(layers.indexOf(targets[0]), 0, folder)
      rearrange(next, 'group into folder')
      set({ selectedLayerIds: [folder.id], selectedObjectId: folder.id })
    },
    dissolveFolder: (id) => {
      get().exitAllGroups()
      const { layers } = get()
      const tree = getLayerTree(layers)
      const folder = tree.byId.get(id)
      if (folder?.type !== 'FRAME') return
      const members = childrenOf(tree, id)
      const released = members.map((l) => withParent(l, folder.parentId ?? null))
      rearrange(
        layers.flatMap((l) => (l === folder ? released : members.includes(l) ? [] : [l])),
        'folder dissolution'
      )
      set({ selectedLayerIds: members.map((l) => l.id) })
    },
    syncLayerOrder: (entered) => {
      const { fabricCanvas, layers } = get()
      if (!fabricCanvas) return
      tidyStack(fabricCanvas, layers, entered)
      set({ layers: sortLayersByCanvas(fabricCanvas, layers) })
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
