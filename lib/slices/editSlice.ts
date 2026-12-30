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
import { canFitToGrid, getGridShift } from '../editor/gridFit'
import { EDITOR_LABELS } from '../editor/labels'
import { findOpenShift } from '../editor/openSpot'
import { restack, type StackMode } from '../editor/stackOrder'
import { getParentPlaneBox } from '../geometry/resize'
import { boxContainsPoint, moveInScene } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { internalsOf } from '../canvas/internals'
import { getViewCenter, getVisibleBox } from '../canvas/viewport'
import { markDrawn, placeCopiesInLayouts, remarkMoved } from '../frames/boardLayout'
import { moveWithFollowers } from '../frames/followers'
import { getFrameMembers, isFrame, withFrameMembers } from '../frames/frames'
import { createCarrierLookup, sharedCarrierId } from '../frames/marks'
import { isConnector } from '../connectors/connectors'
import { isInOpenGroup } from '../groups/groupEditing'
import { refreshInstances } from '../components/instance'
import { componentNameOf, isNamedAfter } from '../components/instanceNames'
import { isInstance } from '../components/nodePaths'
import { applyCurrentStyles } from './componentHelpers'
import { detachInstance } from './detachInstance'
import { parentIdFor } from './groupEditSlice'
import { dissolveContainers, isUngroupable } from './ungroup'

const COPY_OFFSET = 20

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
  // コピーした後に変わった部品・トークン・明暗を当ててから置く
  isPasted?: boolean
  // 全体が見えて、ほかのものにぴったり重ならない所へずらす
  shouldFindSpot?: boolean
  // 自動で並べるフレームの中を、並べ直すか
  settle?: boolean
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
  // グループやフレームの入れ物だけをなくし、中身を残す
  ungroupSelection: () => void
  alignSelection: (mode: AlignMode) => void
  // 選んだ要素を1つずつ、近いグリッドの交点へ動かす（大きさは変えない）
  fitSelectionToGrid: () => void
  restackSelection: (mode: StackMode) => void
}

const idsOf = (objects: fabric.Object[]): string[] => objects.flatMap((o) => o.data?.id ?? [])

const moveAll = (objects: fabric.Object[], { x, y }: Point2D): void =>
  objects.forEach((obj) => moveInScene(obj, x, y))

// 複製した側と元の側で、要素ID・名前・線のつながり・載っている要素・中の並び順を入れ替える。
// Alt+ドラッグでは元の要素が動いて離れるため、つながった線は残った側に付ける
const swapIdentity = (a: fabric.Object, b: fabric.Object): void => {
  const { id, connect, name, markOf, layoutOrder } = a.data ?? {}
  const other = b.data ?? {}
  a.data = {
    ...a.data,
    id: other.id,
    connect: other.connect,
    name: other.name,
    markOf: other.markOf,
    layoutOrder: other.layoutOrder,
  }
  b.data = { ...b.data, id, connect, name, markOf, layoutOrder }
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
    const carrierOf = createCarrierLookup(objects)
    const known = [...get().layers]
    // 奥の要素から番号を付け、元と同じ順にする（一覧の先頭は最前面）
    const settled = [...copied].reverse().map((layer) => {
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
        // 一緒に貼った要素の上の書き込みは、その要素と同じ所に入れる
        const placed = obj && (carrierOf(obj) ?? obj)
        next.parentId = placed ? (parentIdFor(get(), placed) ?? undefined) : undefined
      }
      if (isFrame(obj)) obj.data = { ...obj.data, name: next.name }
      known.push(next)
      return next
    })
    return settled.reverse()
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
    if (options.isPasted) await refreshInstances(copies, get().components)
    // 復元を待つ間にページが切り替わっていたら、別ページへ混入させない
    const isSamePage = get().fabricCanvas === canvas && get().currentPageId === pageId
    if (!canvas || !isSamePage || options.isCancelled?.()) return { copies: [], idMap }
    if (options.record !== false) get().commitEdits()
    const cloned = cloneLayers(data.layers, idMap)
    const rootIds = new Set(cloned.filter((l) => isTopCopy(l, cloned)).map((l) => l.objectId))
    const roots = copies.filter((o) => !o.data?.id || rootIds.has(o.data.id))
    moveAll(copies, offset)
    if (options.shouldFindSpot) moveAll(copies, findOpenShift(canvas, roots))
    copies.forEach((obj, i) => {
      if (options.getIndex) canvas.insertAt(obj, options.getIndex(i), false)
      else canvas.add(obj)
    })
    const copied = settleCopiedLayers(cloned, copies, !!options.keepParent)
    set((s) => ({ layers: [...copied, ...s.layers] }))
    if (options.keepParent) placeCopiesInLayouts(canvas, idMap)
    get().syncLayerOrder(options.keepParent ? [] : copies)
    remarkMoved(canvas, get().layers, copies)
    if (options.settle !== false) get().settleFrames()
    if (options.isPasted) applyCurrentStyles(get, canvas)
    if (options.select !== false) selectObjects(canvas, roots)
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
      markDrawn(canvas, get().layers, objects)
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
      await insertCopies(
        clipboard,
        { x: target.x - center.x, y: target.y - center.y },
        { isPasted: true, shouldFindSpot: !inPlace }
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
          settle: false,
          getIndex: (order) => canvas.getObjects().indexOf(anchors[order]),
          isCancelled: () => drag.isCancelled,
        }
      )
      if (copies.length === 0) return
      drag.copies = copies
      copies.forEach((copy, i) => originals[i] && swapIdentity(originals[i], copy))
      get().syncLayerOrder()
      // ドラッグの途中で並べ直すと、つかんだ要素まで並びへ引き戻す。離したときに並ぶので、
      // ここで並べるのは、複製ができる前に離していたときだけ
      if (!internalsOf(canvas)._currentTransform) get().settleFrames()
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
      const markOf = sharedCarrierId(roots)
      const group = new fabric.Group(roots, { data: { id, ...(markOf && { markOf }) } })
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
      const selected = getSelectedRoots(canvas)
      if (!selected.some((o) => isUngroupable(o) || isInstance(o))) return
      const roots = takeSelectedRoots(canvas)
      const containers = roots.filter(isUngroupable)
      // グループと一緒に選んだ部品は、元の部品から切り離してほどく。フレームを外すだけなら、部品には触れない
      const isFramesOnly = containers.length > 0 && containers.every(isFrame)
      const targets = roots.flatMap((root) =>
        isInstance(root) && !isFramesOnly ? detachInstance(get, set, canvas, root) : [root]
      )
      // 切り離して出てきたフレームは、部品の中身なので残す
      const released = dissolveContainers(
        get,
        set,
        canvas,
        targets,
        (o) => isUngroupable(o) && (!isFrame(o) || roots.includes(o))
      )
      selectObjects(canvas, released)
      canvas.requestRenderAll()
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
        moveWithFollowers(canvas, get().layers, obj, dx, dy, selected)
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
    fitSelectionToGrid: () => {
      const { fabricCanvas: canvas, gridSize } = get()
      if (!canvas) return
      const roots = takeSelectedRoots(canvas)
      const selected = new Set(roots)
      // 動かすと周りの判定が変わるため、先に全部の移動量を決める
      const moves = roots
        .filter((obj) => canFitToGrid(canvas, get().layers, obj))
        .map((obj) => ({ obj, shift: getGridShift(obj, gridSize) }))
        .filter(({ shift }) => shift.x !== 0 || shift.y !== 0)
      moves.forEach(({ obj, shift }) =>
        moveWithFollowers(canvas, get().layers, obj, shift.x, shift.y, selected)
      )
      selectObjects(canvas, roots)
      if (moves.length === 0) return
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
