import type { StateCreator } from 'zustand'
import { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type { Layer } from '@/types'
import {
  cloneLayers,
  collectLayers,
  enliven,
  getObjectsCenter,
  getSelectedRoots,
  remapIds,
  selectObjects,
  serializeOnCanvas,
  takeSelectedRoots,
  type ClipboardData,
} from '../editor/objectGraph'
import { applyStack } from '../editor/boardStack'
import { createLayersFor } from '../editor/layerFactory'
import { ancestorsOf, childrenOf, getLayerTree } from '../editor/layerTree'
import { autoLayerName, nextTypeName, typeNameOf } from '../editor/layerNames'
import { EDITOR_LABELS } from '../editor/labels'
import { restack, type StackMode } from '../editor/stackOrder'
import { getParentPlaneBox } from '../geometry/resize'
import { boxContainsPoint } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { getViewCenter, getVisibleBox } from '../canvas/viewport'
import { placeCopiesInLayouts } from '../frames/boardLayout'
import { getFrameMembers, isFrame, moveWithMembers, withFrameMembers } from '../frames/frames'
import { isConnector } from '../connectors/connectors'
import { isInOpenGroup } from '../groups/groupEditing'
import { componentNameOf, isNamedAfter } from '../components/instanceNames'
import { isInstance } from '../components/nodePaths'
import { detachInstance } from './detachInstance'
import { parentIdFor } from './groupEditSlice'

const COPY_OFFSET = 20
// 同じ場所への連続した貼り付けとみなす距離（画面上の px）
const SAME_SPOT_PX = 4

export type AlignMode =
  | 'left'
  | 'center'
  | 'right'
  | 'top'
  | 'middle'
  | 'bottom'
  | 'distributeH'
  | 'distributeV'

export interface PasteOptions {
  inPlace?: boolean
  at?: Point2D | null
  // 別のタブなど、このアプリの外から受け取ったデータ
  data?: ClipboardData
}

interface InsertOptions {
  name?: string
  parentId?: string | null
  // フレームを作るとき、最初から中に入れる要素
  members?: fabric.Object[]
  // 差し込む重なり順。省くと、入れ物の中（無ければボード）のいちばん手前に置く
  index?: number
  select?: boolean
  record?: boolean
}

interface CopyOptions {
  keepParent?: boolean
  select?: boolean
  // 何番目かの複製を差し込む重なり順。省くといちばん手前に置く
  getIndex?: (order: number) => number
  record?: boolean
  // 複製ができるのを待つ間に、要らなくなったか
  isCancelled?: () => boolean
}

// 最後に複製したもの。続けて複製したときに、同じ間隔で並べるために控える
interface Duplicate {
  ids: string[]
  // 複製した元の中心
  from: Point2D
}

// 複製を残しながらのドラッグ1回分。やめたときに、始める前へ戻すために控える
interface CopyDrag {
  layers: Layer[]
  lastDuplicate: Duplicate | null
  copies: fabric.Object[]
  isCancelled: boolean
}

// 選択オブジェクトの追加・複製・削除・グループ化・整列・重なり順を扱うスライス。
// 単体/複数/グループ/付箋/インスタンス/フレームを同じ経路で処理し、ID とレイヤーの整合を保つ。
export interface EditSlice {
  clipboard: ClipboardData | null
  // 新しい要素をボードに置き、レイヤー・所属・選択・履歴までそろえる
  insertObjects: (objects: fabric.Object[], options?: InsertOptions) => void
  copySelection: () => ClipboardData | null
  cutSelection: () => ClipboardData | null
  pasteClipboard: (options?: PasteOptions) => Promise<void>
  duplicateSelection: () => Promise<void>
  // Alt+ドラッグ用: 動かす前の位置に複製を残し、ドラッグ中の選択は変えない
  leaveCopies: (moved: Point2D) => Promise<void>
  // ドラッグをやめたとき、残した複製を取り除く（まだできていなければ、置かない）
  takeBackCopies: () => void
  deleteSelection: () => void
  groupSelection: () => void
  ungroupSelection: () => void
  alignSelection: (mode: AlignMode) => void
  restackSelection: (mode: StackMode) => void
}

const idsOf = (objects: fabric.Object[]): string[] => objects.flatMap((o) => o.data?.id ?? [])
const distance = (a: Point2D, b: Point2D): number => Math.hypot(a.x - b.x, a.y - b.y)

// 複製した側と元の側で、要素ID・名前・線のつながり・中の並び順を入れ替える。
// Alt+ドラッグでは元の要素が動いて離れるため、つながった線は残った側に付ける
const swapIdentity = (a: fabric.Object, b: fabric.Object): void => {
  const { id, connect, name, layoutOrder } = a.data ?? {}
  const other = b.data ?? {}
  a.data = {
    ...a.data,
    id: other.id,
    connect: other.connect,
    name: other.name,
    layoutOrder: other.layoutOrder,
  }
  b.data = { ...b.data, id, connect, name, layoutOrder }
  if (a.type !== 'group' || isInstance(a)) return
  const others = (b as fabric.Group).getObjects()
  ;(a as fabric.Group).getObjects().forEach((child, i) => {
    if (others[i]) swapIdentity(child, others[i])
  })
}

// 要素が入っている入れ物のレイヤーID。フレームごと選んでいるときの中身は、そのフレームのある所
const outerParentId = (
  layers: Layer[],
  obj: fabric.Object,
  selectedIds: Set<string>
): string | null => {
  const layer = layers.find((l) => l.objectId === obj.data?.id)
  const owner =
    layer && ancestorsOf(getLayerTree(layers), layer).find((l) => selectedIds.has(l.objectId))
  return (owner ?? layer)?.parentId ?? null
}

export const createEditSlice: StateCreator<CanvasStore, [], [], EditSlice> = (set, get) => {
  let lastPaste: { id: string; at: Point2D; count: number } | null = null
  let lastDuplicate: Duplicate | null = null
  let copyDrag: CopyDrag | null = null

  const copyRoots = (canvas: fabric.Canvas, roots: fabric.Object[]): ClipboardData => {
    const objects = withFrameMembers(canvas, get().layers, roots)
    return {
      id: crypto.randomUUID(),
      objects: objects.map((o) => serializeOnCanvas(canvas, o)),
      layers: collectLayers(get().layers, idsOf(objects)),
      center: getObjectsCenter(roots),
    }
  }

  // 複製したレイヤーの名前と親を決める。自動で付いた名前は、内容か次の番号で付け直す
  const settleCopiedLayers = (
    copied: Layer[],
    objects: fabric.Object[],
    keepParent: boolean
  ): Layer[] => {
    const inside = new Set(copied.map((l) => l.id))
    const byId = new Map(objects.map((o) => [o.data?.id, o]))
    const known = [...get().layers]
    return copied.map((layer) => {
      const obj = byId.get(layer.objectId)
      const isRoot = !layer.parentId || !inside.has(layer.parentId)
      const next = { ...layer }
      const componentName = componentNameOf(obj?.data, get().components)
      if (layer.isAutoNamed && obj) next.name = autoLayerName(obj, known)
      // 部品は、いくつ置いても同じ部品なので、名前もそろえる
      else if (componentName !== undefined && isNamedAfter(layer.name, componentName)) {
        next.name = componentName
      } else if (isRoot) next.name = `${layer.name}${EDITOR_LABELS.copySuffix}`
      if (isRoot && !keepParent) {
        next.parentId = obj ? (parentIdFor(get(), obj) ?? undefined) : undefined
      }
      if (isFrame(obj)) obj.data = { ...obj.data, name: next.name }
      known.push(next)
      return next
    })
  }

  const insertCopies = async (
    data: ClipboardData,
    offset: Point2D,
    options: CopyOptions
  ): Promise<{ copies: fabric.Object[]; idMap: Map<string, string> }> => {
    const canvas = get().fabricCanvas
    const pageId = get().currentPageId
    const { objects, idMap } = remapIds(data.objects)
    const copies = await enliven(objects)
    // 復元を待つ間にページが切り替わっていたら、別ページへ混入させない
    const isSamePage = get().fabricCanvas === canvas && get().currentPageId === pageId
    if (!canvas || !isSamePage || options.isCancelled?.()) return { copies: [], idMap }
    if (options.record !== false) get().commitEdits()
    copies.forEach((obj, i) => {
      obj.set({ left: (obj.left ?? 0) + offset.x, top: (obj.top ?? 0) + offset.y })
      obj.setCoords()
      if (options.getIndex) canvas.insertAt(obj, options.getIndex(i), false)
      else canvas.add(obj)
    })
    const copied = settleCopiedLayers(cloneLayers(data.layers, idMap), copies, !!options.keepParent)
    set((s) => ({ layers: [...copied, ...s.layers] }))
    if (options.keepParent) placeCopiesInLayouts(canvas, idMap)
    get().syncLayerOrder(options.keepParent ? [] : copies)
    get().settleFrames()
    if (options.select !== false) {
      const roots = new Set(copied.filter((l) => isTopCopy(l, copied)).map((l) => l.objectId))
      selectObjects(
        canvas,
        copies.filter((o) => !o.data?.id || roots.has(o.data.id))
      )
    }
    canvas.requestRenderAll()
    if (options.record !== false) get().saveHistory()
    return { copies, idMap }
  }

  // 複製した中で、フレームの子として付いてきたものではない要素か
  const isTopCopy = (layer: Layer, copied: Layer[]): boolean => {
    let parent = copied.find((l) => l.id === layer.parentId)
    while (parent) {
      if (parent.type === 'SECTION') return false
      parent = copied.find((l) => l.id === parent?.parentId)
    }
    return true
  }

  return {
    clipboard: null,
    insertObjects: (
      objects,
      { name, parentId, members = [], index, select = true, record = true } = {}
    ) => {
      const canvas = get().fabricCanvas
      if (!canvas || objects.length === 0) return
      const onCanvas = new Set(canvas.getObjects())
      const added = objects.filter((obj) => !onCanvas.has(obj))
      // 描き終えた図形など、もうボードにあるものは、それ自体が記録待ちになっている
      if (added.length === objects.length) get().commitEdits()
      added.forEach((obj) => canvas.add(obj))
      if (index !== undefined) objects.forEach((obj, i) => canvas.moveTo(obj, index + i))
      const created = objects.reduce<Layer[]>((made, obj) => {
        const layers = createLayersFor(obj, {
          name,
          parentId: parentId === undefined ? parentIdFor(get(), obj) : parentId,
          existing: [...get().layers, ...made],
        })
        return [...layers, ...made]
      }, [])
      const memberIds = new Set(idsOf(members))
      set((s) => ({
        layers: [
          ...created,
          ...s.layers.map((l) =>
            memberIds.has(l.objectId) ? { ...l, parentId: created[0].id } : l
          ),
        ],
      }))
      get().syncLayerOrder(index === undefined ? objects : [])
      get().settleFrames()
      if (select) selectObjects(canvas, objects)
      canvas.requestRenderAll()
      if (record) get().saveHistory()
    },
    copySelection: () => {
      const canvas = get().fabricCanvas
      const roots = canvas ? getSelectedRoots(canvas) : []
      if (!canvas || roots.length === 0) return null
      const clipboard = copyRoots(canvas, roots)
      set({ clipboard })
      return clipboard
    },
    cutSelection: () => {
      const clipboard = get().copySelection()
      if (!clipboard) return null
      // 空のフォルダは写せていないため、消さずに残す
      const { layers, selectedLayerIds, setSelectedLayerIds } = get()
      const tree = getLayerTree(layers)
      setSelectedLayerIds(selectedLayerIds.filter((id) => childrenOf(tree, id).length > 0))
      get().deleteSelection()
      return clipboard
    },
    pasteClipboard: async ({ inPlace, at, data } = {}) => {
      const canvas = get().fabricCanvas
      const clipboard = data ?? get().clipboard
      if (!canvas || !clipboard) return
      if (data) set({ clipboard: data })
      const { center } = clipboard
      const isVisible = boxContainsPoint(getVisibleBox(canvas), center)
      const target = inPlace ? center : (at ?? (isVisible ? center : getViewCenter(canvas)))
      // 同じ場所へ続けて貼るときや、元の要素にちょうど重なるときは、少しずつずらす
      const isRepeat =
        lastPaste?.id === clipboard.id &&
        distance(lastPaste.at, target) * canvas.getZoom() < SAME_SPOT_PX
      const isOnSource = !inPlace && distance(center, target) < COPY_OFFSET / 2
      const count = isRepeat && lastPaste ? lastPaste.count + 1 : isOnSource ? 1 : 0
      lastPaste = { id: clipboard.id, at: target, count }
      const shift = inPlace ? 0 : count * COPY_OFFSET
      await insertCopies(
        clipboard,
        { x: target.x - center.x + shift, y: target.y - center.y + shift },
        {}
      )
    },
    duplicateSelection: async () => {
      const canvas = get().fabricCanvas
      const roots = canvas ? getSelectedRoots(canvas) : []
      if (!canvas || roots.length === 0) return
      const data = copyRoots(canvas, roots)
      const ids = idsOf(roots)
      // 直前に複製したものを動かしてから続けて複製すると、同じ間隔で並べる
      const isRepeat =
        lastDuplicate?.ids.length === ids.length &&
        lastDuplicate.ids.every((id) => ids.includes(id))
      const offset =
        isRepeat && lastDuplicate
          ? { x: data.center.x - lastDuplicate.from.x, y: data.center.y - lastDuplicate.from.y }
          : { x: COPY_OFFSET, y: COPY_OFFSET }
      const { layers } = get()
      const originals = withFrameMembers(canvas, layers, roots)
      const parentIds = originals.map((o) => outerParentId(layers, o, new Set(ids)))
      canvas.discardActiveObject()
      const { idMap } = await insertCopies(data, offset, {
        keepParent: true,
        // 違う入れ物のものを一緒に選んでいたら、それぞれの入れ物の中で、元のいちばん手前の上に置く
        getIndex: (order) => {
          const parentId = parentIds[order]
          const top = originals[parentIds.lastIndexOf(parentId)]
          const placed = parentIds.slice(0, order).filter((id) => id === parentId).length
          return canvas.getObjects().indexOf(top) + 1 + placed
        },
      })
      lastDuplicate = { ids: ids.flatMap((id) => idMap.get(id) ?? []), from: data.center }
    },
    leaveCopies: async (moved) => {
      const canvas = get().fabricCanvas
      const roots = canvas ? getSelectedRoots(canvas) : []
      if (!canvas || roots.length === 0) return
      const { layers } = get()
      const originals = withFrameMembers(canvas, layers, roots)
      const frameOf = new Map(
        roots
          .filter(isFrame)
          .flatMap((frame) => getFrameMembers(canvas, layers, frame).map((o) => [o, frame]))
      )
      // 残した側の重なりが変わらないよう、それぞれの元のすぐ奥に置く。
      // フレームの中身は、動かした側と交互に重ならないよう、フレームごと奥へ置く
      const anchors = originals.map((o) => frameOf.get(o) ?? o)
      const data = copyRoots(canvas, roots)
      const drag: CopyDrag = { layers, lastDuplicate, copies: [], isCancelled: false }
      copyDrag = drag
      const { copies } = await insertCopies(
        data,
        { x: -moved.x, y: -moved.y },
        {
          keepParent: true,
          select: false,
          record: false,
          getIndex: (order) => canvas.getObjects().indexOf(anchors[order]),
          isCancelled: () => drag.isCancelled,
        }
      )
      if (copies.length === 0) return
      drag.copies = copies
      copies.forEach((copy, i) => originals[i] && swapIdentity(originals[i], copy))
      get().syncLayerOrder()
      lastDuplicate = {
        ids: idsOf(roots),
        from: { x: data.center.x - moved.x, y: data.center.y - moved.y },
      }
    },
    takeBackCopies: () => {
      const { fabricCanvas: canvas } = get()
      if (!canvas || !copyDrag) return
      copyDrag.isCancelled = true
      if (copyDrag.copies.length === 0) return
      canvas.remove(...copyDrag.copies)
      lastDuplicate = copyDrag.lastDuplicate
      set({ layers: copyDrag.layers })
      get().settleFrames()
      canvas.requestRenderAll()
    },
    deleteSelection: () => {
      get().commitEdits()
      const { fabricCanvas: canvas, layers, selectedLayerIds } = get()
      const roots = canvas ? getSelectedRoots(canvas) : []
      const ids = new Set(idsOf(roots))
      // フォルダのように、一覧でだけ選べるものも一緒に消す
      const targets = layers.filter((l) => ids.has(l.objectId) || selectedLayerIds.includes(l.id))
      if (!canvas || roots.length + targets.length === 0) return
      canvas.discardActiveObject()
      if (targets.length > 0) get().removeLayers(targets.map((l) => l.id))
      // レイヤーを失っている古い要素も、残さず取り除く
      const remaining = new Set(canvas.getObjects())
      roots.filter((o) => remaining.has(o)).forEach((o) => canvas.remove(o))
      canvas.requestRenderAll()
      set({ selectedObjectId: null })
      get().saveHistory()
    },
    groupSelection: () => {
      const canvas = get().fabricCanvas
      if (!canvas || getSelectedRoots(canvas).filter((o) => !isFrame(o)).length < 2) return
      const roots = takeSelectedRoots(canvas).filter((o) => !isFrame(o))
      const topIndex = canvas.getObjects().indexOf(roots[roots.length - 1])
      canvas.remove(...roots)
      const id = crypto.randomUUID()
      const group = new fabric.Group(roots, { data: { id } })
      canvas.insertAt(group, topIndex - roots.length + 1, false)

      const objectIds = new Set(idsOf(roots))
      const { layers } = get()
      const children = layers.filter((l) => objectIds.has(l.objectId))
      const isGathered = new Set(children.map((l) => l.parentId ?? null)).size > 1
      const childIds = new Set(children.map((l) => l.id))
      const groupLayer: Layer = {
        id,
        name: nextTypeName(typeNameOf(group), layers),
        visible: true,
        locked: false,
        objectId: id,
        type: 'GROUP',
        parentId: children[0]?.parentId,
        children: [...childIds],
        expanded: false,
        isAutoNamed: true,
      }
      set({
        layers: [
          groupLayer,
          ...layers.map((l) => (childIds.has(l.id) ? { ...l, parentId: id } : l)),
        ],
      })
      // 違う入れ物から集めたときは、グループを入れた所の中身のいちばん手前に置く
      get().syncLayerOrder(isGathered ? [group] : [])
      get().settleFrames()
      selectObjects(canvas, [group])
      get().saveHistory()
    },
    ungroupSelection: () => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      if (!getSelectedRoots(canvas).some((o) => o.type === 'group')) return
      // 部品は、先に元の部品から切り離す
      const roots = takeSelectedRoots(canvas).flatMap((root) =>
        isInstance(root) ? detachInstance(get, set, canvas, root) : [root]
      )
      const released = roots.flatMap((root) => {
        if (root.type !== 'group') return [root]
        const group = root as fabric.Group
        const index = canvas.getObjects().indexOf(group)
        const items = [...group.getObjects()]
        // destroy が子の座標・回転・拡大率を絶対値へ戻す（独自計算は二重適用でズレるため使わない）
        group.destroy()
        canvas.remove(group)

        const { layers, components } = get()
        const groupLayer = layers.find((l) => l.objectId === group.data?.id)
        const parentId = groupLayer?.parentId
        const known = new Map(layers.map((l) => [l.objectId, l]))
        const created = items.reduce<Layer[]>((made, item) => {
          const isFree = !known.get(item.data?.id ?? '')?.locked
          item.set({ selectable: isFree, evented: isFree })
          if (known.has(item.data?.id ?? '')) return made
          const existing = [...made, ...layers]
          return [...createLayersFor(item, { parentId, existing, components }), ...made]
        }, [])
        items.forEach((item, i) => canvas.insertAt(item, index + i, false))
        set({
          layers: [
            ...created,
            ...layers
              .filter((l) => l !== groupLayer)
              .map((l) => (groupLayer && l.parentId === groupLayer.id ? { ...l, parentId } : l)),
          ],
        })
        return items
      })
      get().syncLayerOrder()
      get().settleFrames()
      selectObjects(canvas, released)
      get().saveHistory()
    },
    alignSelection: (mode) => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      const isDistribute = mode === 'distributeH' || mode === 'distributeV'
      // つながった線は相手に付いて動くため、整列の対象にしない
      const count = getSelectedRoots(canvas).filter((o) => !isConnector(o)).length
      if (count < (isDistribute ? 3 : 2)) return
      const roots = takeSelectedRoots(canvas)
      const selected = new Set(roots)
      // 原点や回転に左右されないよう、left/top ではなく外接矩形で揃える
      const items = roots
        .filter((o) => !isConnector(o))
        .map((obj) => ({ obj, box: getParentPlaneBox(obj) }))
      const left = Math.min(...items.map((i) => i.box.left))
      const right = Math.max(...items.map((i) => i.box.right))
      const top = Math.min(...items.map((i) => i.box.top))
      const bottom = Math.max(...items.map((i) => i.box.bottom))
      const move = (obj: fabric.Object, dx: number, dy: number) =>
        moveWithMembers(canvas, get().layers, obj, dx, dy, selected)
      if (isDistribute) {
        const [start, end] =
          mode === 'distributeH' ? (['left', 'right'] as const) : (['top', 'bottom'] as const)
        const sorted = [...items].sort((a, b) => a.box[start] - b.box[start])
        const span = mode === 'distributeH' ? right - left : bottom - top
        const used = sorted.reduce((sum, i) => sum + i.box[end] - i.box[start], 0)
        const gap = (span - used) / (sorted.length - 1)
        let cursor = sorted[0].box[start]
        sorted.forEach(({ obj, box }) => {
          const delta = cursor - box[start]
          move(obj, mode === 'distributeH' ? delta : 0, mode === 'distributeV' ? delta : 0)
          cursor += box[end] - box[start] + gap
        })
      } else {
        items.forEach(({ obj, box }) => {
          const deltas: Record<
            Exclude<AlignMode, 'distributeH' | 'distributeV'>,
            [number, number]
          > = {
            left: [left - box.left, 0],
            center: [(left + right - box.left - box.right) / 2, 0],
            right: [right - box.right, 0],
            top: [0, top - box.top],
            middle: [0, (top + bottom - box.top - box.bottom) / 2],
            bottom: [0, bottom - box.bottom],
          }
          move(obj, ...deltas[mode])
        })
      }
      selectObjects(canvas, roots)
      canvas.fire('object:modified', { target: canvas.getActiveObject() ?? undefined })
    },
    restackSelection: (mode) => {
      const canvas = get().fabricCanvas
      const roots = canvas ? getSelectedRoots(canvas) : []
      if (!canvas || roots.length === 0) return
      // グループや部品の中を編集しているときは、その中だけで入れ替える
      const scope = canvas.getObjects().filter((o) => isInOpenGroup(canvas, o))
      applyStack(canvas, restack(get().layers, roots, mode, scope))
      get().syncLayerOrder()
      canvas.requestRenderAll()
      canvas.fire('object:modified', { target: canvas.getActiveObject() ?? undefined })
    },
  }
}
