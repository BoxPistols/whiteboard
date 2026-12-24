import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import type { CanvasStore } from '../store'
import { relinkConnectors } from '../connectors/connectors'
import { tidyStack } from '../editor/boardStack'
import {
  ancestorsOf,
  canContain,
  childrenOf,
  getLayerTree,
  isExpanded,
  type LayerTree,
  parentOf,
  pickOutermost,
} from '../editor/layerTree'
import { applyLock } from '../editor/lock'
import { getLooseMarksOn, getMarksOn } from '../frames/followers'
import { syncContainers } from '../groups/containers'
import { getGroupMembers, getOpenContents } from '../groups/groupEditing'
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
  // 複数レイヤーを一括削除（子孫含む）
  removeLayers: (ids: string[]) => void
  // レイヤーを新しいフォルダにまとめる。フォルダは anchorId（無ければ、いちばん手前）のあった場所に置く
  groupLayersIntoFolder: (layerIds: string[], name?: string, anchorId?: string) => void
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

// 載っている要素と一緒に隠したときは、次に一緒に出せるように印を付ける
const setObjectVisible = (obj: fabric.Object, visible: boolean, isWithCarrier = false) => {
  obj.visible = visible
  const { isHiddenWithCarrier: _flag, ...data } = obj.data ?? {}
  if (obj.data) obj.data = isWithCarrier && !visible ? { ...data, isHiddenWithCarrier: true } : data
}

const isFrameLayer = (layer: Layer): boolean => layer.type === 'SECTION'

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

  // レイヤーとその子孫の要素に載っている書き込み
  const getMarksOnBranches = (rootIds: string[]): fabric.Object[] => {
    const { fabricCanvas: canvas, layers } = get()
    if (!canvas) return []
    const branches = new Set(rootIds.flatMap((id) => [id, ...getDescendantIds(id, layers)]))
    const ids = layers.filter((l) => branches.has(l.id)).map((l) => l.objectId)
    const roots = new Set(ids.flatMap((id) => findFabricObject(canvas, id) ?? []))
    const marks = new Set([...getMarksOn(canvas, layers, roots), ...getLooseMarksOn(canvas, roots)])
    return [...marks].filter((o) => !roots.has(o))
  }

  // 書き込みをまとめたグループを開いていれば、グループごと隠せるように閉じる
  const closeMarkGroupsOn = (rootIds: string[]) => {
    const { fabricCanvas: canvas } = get()
    const opened = canvas ? getOpenContents(canvas) : []
    if (getMarksOnBranches(rootIds).some((o) => opened.includes(o))) get().exitAllGroups()
  }

  // targets を parentId の中へ移すとき、一緒に移す書き込み。別のフレームへ移すときに残すと、
  // ほかの要素の間に並んだり、離れた所に浮いたりする
  const getMovingMarks = (tree: LayerTree, targets: Layer[], parentId: string | null): Layer[] => {
    // グループの中のものも、そのグループの入っているフレームのものとして数える
    const frameOf = (id: string | null | undefined) => {
      const container = id ? tree.byId.get(id) : undefined
      return container && [container, ...ancestorsOf(tree, container)].find(isFrameLayer)
    }
    const leaving = targets.filter((l) => frameOf(l.parentId) !== frameOf(parentId))
    const marks = getMarksOnBranches(leaving.map((l) => l.id))
    const ids = new Set(marks.map((o) => o.data?.id))
    const parent = parentId ? tree.byId.get(parentId) : undefined
    return get().layers.filter(
      (l) =>
        ids.has(l.objectId) && !targets.includes(l) && (!parentId || canContain(tree, parent, l))
    )
  }

  const deselectHidden = (canvas: fabric.Canvas, objects: fabric.Object[]) => {
    const active = canvas.getActiveObject()
    if (active && objects.some((o) => o === active || o.group === active)) {
      canvas.discardActiveObject()
    }
  }

  // 開いているグループは、ボードには中身しか無い。グループ自体にも変更が当たるよう、先に閉じる
  const closeGroupsIn = (rootIds: string[]) => {
    const { openGroupIds, layers } = get()
    const ids = new Set(rootIds.flatMap((id) => [id, ...getDescendantIds(id, layers)]))
    const isOpen = (l: Layer) => ids.has(l.id) && openGroupIds.includes(l.objectId)
    if (layers.some(isOpen)) get().exitAllGroups()
  }

  // レイヤーとその子孫に、キャンバス上の要素への変更をまとめて行う
  const updateBranches = (
    rootIds: string[],
    update: (layer: Layer) => Layer,
    apply: (obj: fabric.Object) => void,
    isDeselected: boolean,
    action: string
  ) => {
    closeGroupsIn(rootIds)
    const { fabricCanvas: canvas, layers } = get()
    const ids = new Set(rootIds.flatMap((id) => [id, ...getDescendantIds(id, layers)]))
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
    removeLayers: (ids) => {
      const { fabricCanvas: canvas, layers, selectedObjectId } = get()
      if (ids.length === 0) return
      const removed = new Set(ids.flatMap((id) => [id, ...getDescendantIds(id, layers)]))
      const targets = layers.filter((l) => removed.has(l.id))
      const objectIds = new Set(targets.map((l) => l.objectId))
      // 一緒に隠した書き込みは、載っていた要素が無くなると出す機会が無いため、ここで出す
      const marks = getMarksOnBranches(ids).filter((o) => o.data?.isHiddenWithCarrier)
      marks.forEach((o) => setObjectVisible(o, true))
      const markIds = new Set(marks.map((o) => o.data?.id))
      let rest = layers
        .filter((l) => !removed.has(l.id))
        .map((l) => (markIds.has(l.objectId) ? withVisible(l, true) : l))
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
    setLayersVisible: (ids, visible) => {
      closeGroupsIn(ids)
      closeMarkGroupsOn(ids)
      // 上の書き込みだけが残ると、詰めて並んだとなりの要素の上に見える。
      // 出すときは、一緒に隠したものだけを出す（先に隠してあった書き込みは、隠したままにする）
      const marks = getMarksOnBranches(ids).filter((o) =>
        visible ? o.data?.isHiddenWithCarrier : o.visible !== false
      )
      const markIds = new Set(marks.map((o) => o.data?.id))
      const markLayers = get().layers.filter((l) => markIds.has(l.objectId))
      updateBranches(
        [...ids, ...markLayers.map((l) => l.id)],
        (l) => withVisible(l, visible),
        (obj) => setObjectVisible(obj, visible, marks.includes(obj)),
        !visible,
        'visibility'
      )
    },
    setLayersLocked: (ids, locked) =>
      updateBranches(
        ids,
        (l) => withLocked(l, locked),
        (obj) => applyLock(obj, locked),
        locked,
        'lock'
      ),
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
      const targets = pickOutermost(tree, ids)
      const parent = targetParentId ? tree.byId.get(targetParentId) : undefined
      if (targets.length === 0) return
      if (targetParentId && !targets.every((l) => canContain(tree, parent, l))) return
      const moved = [...getMovingMarks(tree, targets, targetParentId), ...targets]
      const isStaying = (l: Layer) => !moved.includes(l)
      const rest = layers.filter(isStaying)
      const siblings = childrenOf(tree, targetParentId).filter((l) => !targets.includes(l))
      const next = targetIndex < 0 ? undefined : siblings.slice(targetIndex).find(isStaying)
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
    groupLayersIntoFolder: (layerIds, name, anchorId) => {
      get().exitAllGroups()
      const { layers } = get()
      const tree = getLayerTree(layers)
      const targets = pickOutermost(tree, layerIds)
      const anchor = targets.find((l) => l.id === anchorId) ?? targets[0]
      if (!anchor) return
      const parent = parentOf(tree, anchor)
      const isAllowed = !parent || targets.every((l) => canContain(tree, parent, l))
      const folder = createFolderLayer(layers, name, isAllowed ? parent?.id : null)
      const marks = getMovingMarks(tree, targets, folder.parentId ?? null)
      const moved = new Set([...marks, ...targets])
      const next = layers.map((l) => (moved.has(l) ? withParent(l, folder.id) : l))
      next.splice(layers.indexOf(anchor), 0, folder)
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
