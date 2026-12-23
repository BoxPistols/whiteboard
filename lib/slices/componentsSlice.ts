import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type {
  ComponentDefinition,
  InstancePlacement,
  InstanceSize,
  NodeOverride,
} from '../components/componentTypes'
import { captureNodes } from '../components/captureNodes'
import { COMPONENTS_STORAGE_KEY, COMPONENT_LABELS } from '../components/componentConstants'
import {
  applyOverrides,
  buildContent,
  buildInstance,
  readPlacement,
  rebuildInstance,
  resolveVariant,
  syncInstances,
} from '../components/instance'
import { mergeOverride } from '../components/instanceChanges'
import { hasLayout, layoutPlaced } from '../components/instanceLayout'
import { findRenames, isNamedAfter, renameLayersOnCanvas } from '../components/instanceNames'
import { dependsOn, mergeDefinitions, readDefinitions } from '../components/library'
import { isInstance } from '../components/nodePaths'
import { getViewCenter } from '../canvas/viewport'
import { getObjectText } from '../editor/layerNames'
import { isAspectLocked } from '../editor/objectProps'
import { selectObjects, takeSelectedRoots } from '../editor/objectGraph'
import { withFrameMembers } from '../frames/frames'
import { getSceneBox, getSceneCenter, unionBoxes } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { getObjectSize } from '../geometry/resize'
import { loadLibraryRecord, saveLibraryRecord } from '../storage'
import { getActiveTarget, getEditingOwner } from '../text/editingOwner'
import {
  applyCurrentStyles,
  commitComponents,
  placementAt,
  renameOnOtherPages,
  swapForInstance,
} from './componentHelpers'
import { detachInstance } from './detachInstance'

const SPREAD_STEP = 20
const SAME_SPOT = 1

// 再利用部品（コンポーネント）の登録・配置・上書きを扱うスライス。
// 定義はボード全体で共有し、ページをまたいで配置・一括更新できる。
export interface ComponentsSlice {
  components: ComponentDefinition[]
  // isReload なら、手元の内容を保存されている内容で置き換える（ほかのタブで変わったとき）
  loadSavedComponents: (options?: { isReload?: boolean }) => Promise<void>
  mergeComponents: (definitions: unknown) => Promise<void>
  // 履歴をたどるとき、登録内容をその時点へ戻す
  restoreComponents: (components: ComponentDefinition[]) => void
  createComponentFromSelection: () => Promise<void>
  insertInstance: (componentId: string, at?: Point2D, variantId?: string) => Promise<void>
  renameComponent: (id: string, name: string) => void
  removeComponent: (id: string) => void
  // インスタンスを、元コンポーネントとつながりのない通常のグループにする
  detachInstance: () => void
  // nodeKey は中の要素の指し方（nodePaths）。instanceId が無ければ選択中のインスタンスが対象
  setInstanceOverride: (nodeKey: string, patch: NodeOverride, instanceId?: string) => Promise<void>
  // 置いた先で変えた文字・色・大きさをやめて、元の部品と同じにする（位置・回転・バリアントは残す）
  resetInstance: () => Promise<void>
  // 古い版のインスタンスを更新する（ページ読込・Undo 後に呼ぶ）
  syncCanvasInstances: () => Promise<void>
}

const nextComponentName = (components: ComponentDefinition[]): string => {
  const names = new Set(components.map((c) => c.name))
  let n = components.length + 1
  while (names.has(`${COMPONENT_LABELS.defaultName} ${n}`)) n += 1
  return `${COMPONENT_LABELS.defaultName} ${n}`
}

// 続けて配置しても重ならないよう、空いている位置まで少しずつずらす
const findFreeSpot = (canvas: fabric.Canvas, point: Point2D): Point2D => {
  const centers = canvas.getObjects().map(getSceneCenter)
  let spot = point
  while (centers.some((c) => Math.hypot(c.x - spot.x, c.y - spot.y) < SAME_SPOT)) {
    spot = { x: spot.x + SPREAD_STEP, y: spot.y + SPREAD_STEP }
  }
  return spot
}

// 登録した要素があった場所に、同じ見た目で置くための配置
const placementOf = (roots: fabric.Object[]): InstancePlacement => {
  const [first] = roots
  const id = crypto.randomUUID()
  if (roots.length === 1 && first.type === 'group') return { ...readPlacement(first), id }
  // 単体図形の回転・不透明度は中身側に残るため、配置側では持たない
  const { left, top } = unionBoxes(roots.map(getSceneBox))
  return { id, left, top, angle: 0, opacity: 1, flipX: false, flipY: false }
}

export const createComponentsSlice: StateCreator<CanvasStore, [], [], ComponentsSlice> = (
  set,
  get
) => ({
  components: [],
  loadSavedComponents: async ({ isReload = false } = {}) => {
    const raw = await loadLibraryRecord(COMPONENTS_STORAGE_KEY)
    const loaded = mergeDefinitions([], readDefinitions(raw))
    // 読み込んでいる間に登録されたものは消さない
    set((s) => ({ components: isReload ? loaded : mergeDefinitions(loaded, s.components) }))
  },
  mergeComponents: async (definitions) => {
    const incoming = readDefinitions(definitions)
    if (incoming.length === 0) return
    const components = mergeDefinitions(get().components, incoming)
    set({ components })
    await saveLibraryRecord(COMPONENTS_STORAGE_KEY, components)
  },
  restoreComponents: (components) => {
    // いまのページのレイヤーは、履歴がそのまま戻す
    renameOnOtherPages(get, set, findRenames(get().components, components))
    commitComponents(set, components)
  },
  createComponentFromSelection: async () => {
    const { fabricCanvas: canvas, layers, components, currentPageId, componentEdit } = get()
    if (!canvas || componentEdit) return
    const selected = takeSelectedRoots(canvas)
    if (selected.length === 0) return
    // 配置済みインスタンスをそのまま再登録しても意味がないため、選択だけ戻す
    if (selected.length === 1 && isInstance(selected[0])) {
      selectObjects(canvas, selected)
      return
    }
    const roots = withFrameMembers(canvas, layers, selected)
    const layer = layers.find((l) => l.objectId === selected[0].data?.id)
    const only = selected.length === 1 ? selected[0] : null
    const hasOwnName = !!only && !!layer && (!layer.isAutoNamed || !!getObjectText(only))
    const definition: ComponentDefinition = {
      ...(await buildContent(captureNodes(roots, get()))),
      id: crypto.randomUUID(),
      name: hasOwnName ? layer.name : nextComponentName(components),
      version: 1,
      lockAspect: roots.length === 1 ? isAspectLocked(roots[0]) : false,
    }
    const instance = await buildInstance(definition, placementOf(roots))
    if (get().fabricCanvas !== canvas || get().currentPageId !== currentPageId) return
    commitComponents(set, [...get().components, definition])
    swapForInstance(get, set, roots, instance, { name: definition.name, parentId: layer?.parentId })
    get().saveHistory()
  },
  insertInstance: async (componentId, at, variantId) => {
    const { fabricCanvas: canvas, components, currentPageId, componentEdit } = get()
    const definition = components.find((c) => c.id === componentId)
    if (!canvas || !definition) return
    // 編集中の部品の中に、その部品（を含む部品）を置くと、入れ子が終わらなくなる
    if (componentEdit && dependsOn(components, componentId, componentEdit.componentId)) return
    const center = at ?? getViewCenter(canvas)
    const { left, top, ...placement } = placementAt(
      resolveVariant(definition, variantId),
      center,
      variantId
    )
    const instance = await buildInstance(definition, { ...placement, left, top })
    if (get().fabricCanvas !== canvas || get().currentPageId !== currentPageId) return
    // 画像の読み込みを待つ間に、続けて置いたものが先に並んでいることがある
    const spot = findFreeSpot(canvas, center)
    instance.set({ left: left + spot.x - center.x, top: top + spot.y - center.y })
    get().insertObjects([instance], { name: definition.name, record: false })
    applyCurrentStyles(get, canvas)
    get().saveHistory()
  },
  renameComponent: (id, name) => {
    const { components, fabricCanvas: canvas, layers, componentEdit: session } = get()
    const next = components.map((c) => (c.id === id ? { ...c, name } : c))
    const renames = findRenames(components, next)
    commitComponents(set, next)
    renameOnOtherPages(get, set, renames)
    if (canvas) set({ layers: renameLayersOnCanvas(canvas, layers, renames) })
    // 編集のために広げているものは、終えたときに置き直すレイヤーの名前を変えておく
    if (
      session?.componentId === id &&
      renames.some((r) => isNamedAfter(session.layerName, r.from))
    ) {
      get().restoreEditSession({ ...session, layerName: name })
    }
    get().scheduleHistory()
  },
  removeComponent: (id) => {
    if (get().componentEdit?.componentId === id) return
    commitComponents(
      set,
      get().components.filter((c) => c.id !== id)
    )
    get().scheduleHistory()
  },
  detachInstance: () => {
    get().commitEdits()
    const canvas = get().fabricCanvas
    if (!canvas || !isInstance(getActiveTarget(canvas))) return
    const [instance] = takeSelectedRoots(canvas)
    const detached = detachInstance(get, set, canvas, instance)
    get().syncLayerOrder()
    get().settleFrames()
    selectObjects(canvas, detached)
    get().saveHistory()
  },
  setInstanceOverride: async (nodeKey, patch, instanceId) => {
    const canvas = get().fabricCanvas
    const target = instanceId
      ? canvas?.getObjects().find((o) => o.data?.id === instanceId)
      : getActiveTarget(canvas)
    if (!canvas || !isInstance(target) || !target.data) return
    const overrides = mergeOverride(target.data.overrides, nodeKey, patch)
    target.data = { ...target.data, overrides }
    applyOverrides(target, { [nodeKey]: patch })
    if (patch.text !== undefined) {
      const definition = get().components.find((c) => c.id === target.data?.componentId)
      const isWriting = getEditingOwner(canvas.getActiveObject()) === target
      if (!target.data.size) layoutPlaced(target)
      // 大きさを決めて置いたものは、元の部品から並べ直した後に、その大きさに合わせる。
      // 書いている間は、書いている要素が入れ替わらないよう、終わるまで待つ
      else if (definition && hasLayout(target) && !isWriting) {
        await rebuildInstance(target, definition)
        applyCurrentStyles(get, canvas)
      }
    }
    target.setCoords()
    canvas.requestRenderAll()
    canvas.fire('object:modified', { target })
  },
  resetInstance: async () => {
    get().commitEdits()
    const canvas = get().fabricCanvas
    const active = getActiveTarget(canvas)
    if (!canvas || !isInstance(active)) return
    const definition = get().components.find((c) => c.id === active.data?.componentId)
    if (!definition) return
    await rebuildInstance(active, definition, {
      overrides: undefined,
      size: undefined,
      styleScale: undefined,
    })
    applyCurrentStyles(get, canvas)
    canvas.requestRenderAll()
    canvas.fire('object:modified', { target: active })
  },
  syncCanvasInstances: async () => {
    const canvas = get().fabricCanvas
    if (!canvas) return
    await syncInstances(canvas, get().components)
    applyCurrentStyles(get, canvas)
  },
})

type SizeAxis = keyof InstanceSize
const BOTH_AXES: SizeAxis[] = ['width', 'height']

// 傾いた子にとっての向き。90度なら縦と横が入れ替わり、斜めなら両方が変わる
const axesWithin = (child: fabric.Object, axes: SizeAxis[]): SizeAxis[] => {
  const turn = Math.abs((child.angle ?? 0) % 180)
  if (turn === 0) return axes
  return turn === 90 ? axes.map((axis) => (axis === 'width' ? 'height' : 'width')) : BOTH_AXES
}

// 手で変えた大きさを記録し、元の部品を直した後も保つ。axes は変えた向きで、ほかの向きは元の部品に合わせる。
// グループや複数の選択では、中にあるインスタンスのそれぞれに記録する
export const recordInstanceResize = (
  obj: fabric.Object,
  scaleFactor?: number,
  axes: SizeAxis[] = BOTH_AXES
): void => {
  if (!isInstance(obj)) {
    if (obj.type !== 'group' && obj.type !== 'activeSelection') return
    ;(obj as fabric.Group)
      .getObjects()
      .forEach((child) => recordInstanceResize(child, scaleFactor, axesWithin(child, axes)))
    return
  }
  const { size, styleScale = 1, ...data } = obj.data ?? {}
  // 線や文字も一緒に拡大したときは倍率で残し、手で決めていた向きの大きさだけを合わせ直す
  const isScaled = scaleFactor !== undefined
  const kept = isScaled ? BOTH_AXES.filter((axis) => size?.[axis] !== undefined) : axes
  const current = getObjectSize(obj)
  const next = { ...size, ...Object.fromEntries(kept.map((axis) => [axis, current[axis]])) }
  obj.data = {
    ...data,
    ...(Object.keys(next).length > 0 && { size: next }),
    ...((isScaled || styleScale !== 1) && { styleScale: styleScale * (scaleFactor ?? 1) }),
  }
}
