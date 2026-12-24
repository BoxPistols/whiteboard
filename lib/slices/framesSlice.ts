import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import { editScopeOf } from '../components/editScope'
import {
  applyAllFrameLayouts,
  guessLayoutDirection,
  markDrawings,
  remarkMoved,
} from '../frames/boardLayout'
import type { FrameLayout } from '../frames/frameTypes'
import {
  createDropParents,
  createFrame,
  DEFAULT_LAYOUT,
  getFrameIndex,
  getFrameMembers,
  isFrame,
} from '../frames/frames'
import { getMarksOn } from '../frames/followers'
import { createCarrierLookup } from '../frames/marks'
import { boxContainsBox, getSceneBox, unionBoxes } from '../geometry/absolute'
import { leaveContainers } from '../editor/boardStack'
import { getBoardTone } from '../editor/boardTone'
import { autoLayerName } from '../editor/layerNames'
import { settleTables } from '../editor/tableObject'
import { getActiveTarget } from '../text/editingOwner'
import { getSelectedRoots, refitSelection, takeSelectedRoots } from '../editor/objectGraph'

const FRAME_PADDING = 24

// フレーム（中の要素と一緒に動く枠）と、中身の自動配置を扱うスライス。
export interface FramesSlice {
  // 見出しの上で、フレームの名前を変えている途中か
  isRenamingFrame: boolean
  setIsRenamingFrame: (isRenaming: boolean) => void
  // 描いたフレームを加える。完全に囲まれた要素は、その中身になる
  addFrame: (frame: fabric.Object) => void
  // 選択中の要素を囲むフレームを作る。layout を渡すと、中を自動で並べる
  // （向きを渡さなければ、いまの置き方から決める）
  frameSelection: (layout?: Partial<FrameLayout>) => void
  // フレームの自動配置を設定する（null で解除）
  setFrameLayout: (patch: Partial<FrameLayout> | null) => void
  // フレームの見出しを変える（レイヤーの名前も変えるときは updateLayerName を使う）
  renameFrame: (objectId: string, name: string) => void
  // 自動で並べるフレームを整える。moved には、ドラッグして動かした要素を渡す
  // （属するフレームと、並びの中の順を、離した所の位置から決め直す）。
  // lead は、つかんで動かしたもの。自動で並べるフレームには、これに合わせて、全部を続けて入れる
  settleFrames: (moved?: fabric.Object[], lead?: fabric.Object) => void
}

export const createFramesSlice: StateCreator<CanvasStore, [], [], FramesSlice> = (set, get) => ({
  isRenamingFrame: false,
  setIsRenamingFrame: (isRenaming) => set({ isRenamingFrame: isRenaming }),
  addFrame: (frame) => {
    const { fabricCanvas: canvas } = get()
    if (!canvas) return
    // 描いた枠が、開いているグループの中身に数えられないよう、閉じる前に外しておく
    canvas.remove(frame)
    get().exitAllGroups()
    const { layers, componentEdit } = get()
    const box = getSceneBox(frame)
    const placed = new Set(layers.filter((l) => !l.parentId).map((l) => l.objectId))
    const members = canvas
      .getObjects()
      .filter(editScopeOf(componentEdit))
      .filter(
        (o) => !isFrame(o) && placed.has(o.data?.id ?? '') && boxContainsBox(box, getSceneBox(o))
      )
    frame.data = { ...frame.data, name: autoLayerName(frame, layers) }
    const index = getFrameIndex(canvas, layers, frame, members)
    canvas.add(frame)
    get().insertObjects([frame], { parentId: null, members, index })
  },
  frameSelection: (layout) => {
    const { fabricCanvas: canvas, layers, openGroupIds } = get()
    if (!canvas || openGroupIds.length > 0) return
    if (getSelectedRoots(canvas).filter((o) => !isFrame(o)).length === 0) return
    const roots = takeSelectedRoots(canvas).filter((o) => !isFrame(o))
    if (layout) markDrawings(roots)
    const box = unionBoxes(roots.map(getSceneBox))
    const frame = createFrame(
      {
        left: box.left - FRAME_PADDING,
        top: box.top - FRAME_PADDING,
        width: box.width + FRAME_PADDING * 2,
        height: box.height + FRAME_PADDING * 2,
      },
      '',
      getBoardTone(get())
    )
    frame.data = {
      ...frame.data,
      name: autoLayerName(frame, layers),
      ...(layout && {
        layout: { ...DEFAULT_LAYOUT, direction: guessLayoutDirection(roots), ...layout },
      }),
    }
    const index = canvas.getObjects().indexOf(roots[0])
    get().insertObjects([frame], { parentId: null, members: roots, index })
  },
  setFrameLayout: (patch) => {
    const canvas = get().fabricCanvas
    const frame = getActiveTarget(canvas)
    if (!canvas || !isFrame(frame)) return
    const { layout: current } = frame.data ?? {}
    const members = () => getFrameMembers(canvas, get().layers, frame)
    if (patch && !current) markDrawings(members())
    const base = current ?? { ...DEFAULT_LAYOUT, direction: guessLayoutDirection(members()) }
    const layout = patch ? { ...base, ...patch } : undefined
    const { layoutOrder, ...data } = frame.data ?? {}
    // やめている間に置き直したら、次に並べるときは、その位置から順を決める
    frame.data = { ...data, layout, ...(layout && layoutOrder && { layoutOrder }) }
    get().settleFrames()
    canvas.requestRenderAll()
    canvas.fire('object:modified', { target: frame })
  },
  renameFrame: (objectId, name) => {
    const canvas = get().fabricCanvas
    const frame = canvas?.getObjects().find((o) => o.data?.id === objectId)
    if (!canvas || !isFrame(frame)) return
    frame.data = { ...frame.data, name }
    canvas.requestRenderAll()
  },
  settleFrames: (moved = [], lead) => {
    const { fabricCanvas: canvas, layers, openGroupIds, componentEdit } = get()
    if (!canvas) return
    const isTarget = editScopeOf(componentEdit)
    const carrierOf = createCarrierLookup(moved)
    // 要素と、その上の書き込みを一緒に動かしたときは、書き込みをつかんでいても、要素の行き先に合わせる
    const leadItem = lead && (carrierOf(lead) ?? lead)
    if (openGroupIds.length === 0 && moved.length > 0) {
      const byObject = new Map(layers.map((l) => [l.objectId, l]))
      const layerOf = (obj: fabric.Object) => byObject.get(obj.data?.id ?? '')
      const parents = new Map<string, string | null>()
      const parentOf = createDropParents(canvas, layers, leadItem, isTarget)
      // 上の書き込みは、要素と同じ所へ入れる。動かしたフレームの中身は、フレームに入ったまま動くため数えない
      const settled = [...new Set([...moved, ...getMarksOn(canvas, layers, new Set(moved))])]
      const carriedBy = createCarrierLookup(settled)
      settled.forEach((obj) => {
        const layer = layerOf(obj)
        if (!layer || isFrame(obj) || !isTarget(obj)) return
        const next = parentOf(carriedBy(obj) ?? obj)
        if (next !== (layer.parentId ?? null)) parents.set(layer.id, next)
      })
      if (parents.size > 0) {
        set({
          layers: layers.map((l) =>
            parents.has(l.id) ? { ...l, parentId: parents.get(l.id) ?? undefined } : l
          ),
        })
        const changed = settled.filter((o) => parents.has(layerOf(o)?.id ?? ''))
        leaveContainers(canvas, layers, get().layers, changed)
        get().syncLayerOrder(changed)
        remarkMoved(canvas, get().layers, moved, new Set(changed))
      } else remarkMoved(canvas, layers, moved)
    }
    // 表の大きさが変わると、それを並べるフレームも変わる
    const isTableChanged = settleTables(canvas)
    const isMoved = applyAllFrameLayouts(canvas, get().layers, {
      isTarget,
      moved,
      lead: leadItem,
    })
    if (!isMoved && !isTableChanged) return
    refitSelection(canvas)
    canvas.requestRenderAll()
  },
})
