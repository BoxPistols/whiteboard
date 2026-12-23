import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import { editScopeOf } from '../components/editScope'
import { applyAllFrameLayouts } from '../frames/boardLayout'
import type { FrameLayout } from '../frames/frameTypes'
import {
  createFrame,
  DEFAULT_LAYOUT,
  getFrameIndex,
  isFrame,
  settledParentIdFor,
} from '../frames/frames'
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
  // 描いたフレームを加える。完全に囲まれた要素は、その中身になる
  addFrame: (frame: fabric.Object) => void
  // 選択中の要素を囲むフレームを作る。layout を渡すと、中を自動で並べる
  frameSelection: (layout?: FrameLayout) => void
  // フレームの自動配置を設定する（null で解除）
  setFrameLayout: (patch: Partial<FrameLayout> | null) => void
  // フレームの見出しを変える（レイヤーの名前も変えるときは updateLayerName を使う）
  renameFrame: (objectId: string, name: string) => void
  // 自動で並べるフレームを整える。moved には、ドラッグして動かした要素を渡す
  // （属するフレームと、並びの中の順を、離した所の位置から決め直す）
  settleFrames: (moved?: fabric.Object[]) => void
}

export const createFramesSlice: StateCreator<CanvasStore, [], [], FramesSlice> = (set, get) => ({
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
    frame.data = { ...frame.data, name: autoLayerName(frame, layers), ...(layout && { layout }) }
    const index = canvas.getObjects().indexOf(roots[0])
    get().insertObjects([frame], { parentId: null, members: roots, index })
  },
  setFrameLayout: (patch) => {
    const canvas = get().fabricCanvas
    const frame = getActiveTarget(canvas)
    if (!canvas || !isFrame(frame)) return
    const layout = patch ? { ...DEFAULT_LAYOUT, ...frame.data?.layout, ...patch } : undefined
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
  settleFrames: (moved = []) => {
    const { fabricCanvas: canvas, layers, openGroupIds, componentEdit } = get()
    if (!canvas) return
    const isTarget = editScopeOf(componentEdit)
    if (openGroupIds.length === 0 && moved.length > 0) {
      const byObject = new Map(layers.map((l) => [l.objectId, l]))
      const layerOf = (obj: fabric.Object) => byObject.get(obj.data?.id ?? '')
      const parents = new Map<string, string | null>()
      moved.forEach((obj) => {
        const layer = layerOf(obj)
        if (!layer || isFrame(obj) || !isTarget(obj)) return
        const next = settledParentIdFor(canvas, layers, obj, isTarget)
        if (next !== (layer.parentId ?? null)) parents.set(layer.id, next)
      })
      if (parents.size > 0) {
        set({
          layers: layers.map((l) =>
            parents.has(l.id) ? { ...l, parentId: parents.get(l.id) ?? undefined } : l
          ),
        })
        const changed = moved.filter((o) => parents.has(layerOf(o)?.id ?? ''))
        leaveContainers(canvas, layers, get().layers, changed)
        get().syncLayerOrder(changed)
      }
    }
    // 表の大きさが変わると、それを並べるフレームも変わる
    const isTableChanged = settleTables(canvas)
    const isMoved = applyAllFrameLayouts(canvas, get().layers, { isTarget, moved })
    if (!isMoved && !isTableChanged) return
    refitSelection(canvas)
    canvas.requestRenderAll()
  },
})
