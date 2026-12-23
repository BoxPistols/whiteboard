import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type {
  ComponentDefinition,
  InstancePlacement,
  NodeOverride,
} from '../components/componentTypes'
import { COMPONENTS_STORAGE_KEY, COMPONENT_LABELS } from '../components/componentConstants'
import {
  applyOverrides,
  buildContent,
  buildInstance,
  readPlacement,
  replaceInstance,
  resolveVariant,
  syncInstances,
} from '../components/instance'
import { dependsOn, mergeDefinitions, readDefinitions } from '../components/library'
import { isInstance, releaseInstance } from '../components/nodePaths'
import { getViewCenter } from '../canvas/viewport'
import { createLayersFor } from '../editor/layerFactory'
import { getObjectText } from '../editor/layerNames'
import { isAspectLocked } from '../editor/objectProps'
import { selectObjects, serializeObject, takeSelectedRoots } from '../editor/objectGraph'
import { withFrameMembers } from '../frames/frames'
import { getSceneBox, getSceneCenter, unionBoxes } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { getObjectSize } from '../geometry/resize'
import { loadLibraryRecord, saveLibraryRecord } from '../storage'
import { getActiveTarget } from '../text/editingOwner'
import {
  applyCurrentStyles,
  commitComponents,
  placementAt,
  swapForInstance,
} from './componentHelpers'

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
  setInstanceOverride: (nodeKey: string, patch: NodeOverride, instanceId?: string) => void
  resetInstanceOverrides: () => Promise<void>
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
  restoreComponents: (components) => commitComponents(set, components),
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
      ...(await buildContent(roots.map(serializeObject))),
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
    commitComponents(
      set,
      get().components.map((c) => (c.id === id ? { ...c, name } : c))
    )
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
    const canvas = get().fabricCanvas
    const active = getActiveTarget(canvas)
    if (!canvas || !isInstance(active)) return
    const current = get().layers.find((l) => l.objectId === active.data?.id)
    releaseInstance(active)
    const created = createLayersFor(active, {
      name: current?.name,
      parentId: current?.parentId,
      existing: get().layers,
    })
    set((s) => ({ layers: s.layers.flatMap((l) => (l === current ? created : [l])) }))
    selectObjects(canvas, [active])
    canvas.fire('object:modified', { target: active })
  },
  setInstanceOverride: (nodeKey, patch, instanceId) => {
    const canvas = get().fabricCanvas
    const target = instanceId
      ? canvas?.getObjects().find((o) => o.data?.id === instanceId)
      : getActiveTarget(canvas)
    if (!canvas || !isInstance(target) || !target.data) return
    const overrides = {
      ...target.data.overrides,
      [nodeKey]: { ...target.data.overrides?.[nodeKey], ...patch },
    }
    target.data = { ...target.data, overrides }
    applyOverrides(target, { [nodeKey]: patch })
    target.setCoords()
    canvas.requestRenderAll()
    canvas.fire('object:modified', { target })
  },
  resetInstanceOverrides: async () => {
    get().commitEdits()
    const canvas = get().fabricCanvas
    const active = getActiveTarget(canvas)
    if (!canvas || !isInstance(active)) return
    const definition = get().components.find((c) => c.id === active.data?.componentId)
    if (!definition) return
    const next = await replaceInstance(canvas, active, definition, {
      ...readPlacement(active),
      overrides: undefined,
    })
    applyCurrentStyles(get, canvas)
    canvas.requestRenderAll()
    if (next) canvas.fire('object:modified', { target: next })
  },
  syncCanvasInstances: async () => {
    const canvas = get().fabricCanvas
    if (!canvas) return
    // まとめて選んでいる要素の位置は、選択の枠からの相対になっている。
    // そのまま作り直すと離れた所へ動くため、枠を外してから作り直し、後で選び直す
    const isMultiple = canvas.getActiveObject()?.type === 'activeSelection'
    const selected = isMultiple ? takeSelectedRoots(canvas) : []
    const selectedIds = new Set(selected.flatMap((o) => o.data?.id ?? []))
    await syncInstances(canvas, get().components)
    applyCurrentStyles(get, canvas)
    // 待っている間に別の要素が選ばれていたら、そちらを残す
    if (selectedIds.size === 0 || canvas.getActiveObject()) return
    selectObjects(
      canvas,
      canvas.getObjects().filter((o) => selectedIds.has(o.data?.id ?? ''))
    )
  },
})

// 手動リサイズ後の寸法を記録し、元コンポーネントの更新後も大きさを保つ。
// グループや複数の選択では、中にあるインスタンスのそれぞれに記録する
export const recordInstanceResize = (obj: fabric.Object, scaleFactor?: number): void => {
  if (!isInstance(obj)) {
    if (obj.type !== 'group' && obj.type !== 'activeSelection') return
    const children = (obj as fabric.Group).getObjects()
    children.forEach((child) => recordInstanceResize(child, scaleFactor))
    return
  }
  if (!obj.data) return
  if (scaleFactor === undefined) {
    obj.data = { ...obj.data, size: getObjectSize(obj) }
    return
  }
  obj.data = {
    ...obj.data,
    styleScale: (obj.data.styleScale ?? 1) * scaleFactor,
    ...(obj.data.size && { size: getObjectSize(obj) }),
  }
}
