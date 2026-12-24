import type { StoreApi } from 'zustand'
import { idSetOf } from '../canvas/objectLists'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type { ComponentContent, ComponentDefinition } from '../components/componentTypes'
import type { InstancePlacement } from '../components/componentTypes'
import { COMPONENTS_STORAGE_KEY } from '../components/componentConstants'
import { changesText, rebuildInstance } from '../components/instance'
import { hasLayout } from '../components/instanceLayout'
import { renameLayersInPage, type ComponentRename } from '../components/instanceNames'
import { getSameInstances } from '../components/selectedInstances'
import { isConnector, relinkConnectors } from '../connectors/connectors'
import { adjustDefaultTextColors } from '../editor/autoTextColor'
import { getBoardColor, toneOf } from '../editor/boardTone'
import { createLayersFor } from '../editor/layerFactory'
import { refitSelection, selectObjects } from '../editor/objectGraph'
import { applyThemeColors } from '../editor/themeColors'
import { sharedCarrierId } from '../frames/marks'
import type { Point2D } from '../geometry/linear'
import { walkObjects } from '../geometry/resize'
import { refitAncestors } from '../groups/containers'
import { saveLibraryRecord, savePagesToDB } from '../storage'
import { trackRemovals } from '../sync/cloudLink'
import { getDescendantIds } from '../storeHelpers'
import { getActiveTarget, getEditingOwner } from '../text/editingOwner'
import { resolveTokensOnCanvas } from '../tokens/tokenResolver'

const markRedraw = (obj: fabric.Object): void => {
  obj.dirty = true
}

export type GetStore = () => CanvasStore
export type SetStore = StoreApi<CanvasStore>['setState']

// 登録済みの部品を差し替えて保存する
export const commitComponents = (set: SetStore, components: ComponentDefinition[]): void => {
  set((state) => {
    trackRemovals(state.components, components)
    return { components }
  })
  saveLibraryRecord(COMPONENTS_STORAGE_KEY, components).catch((e) => {
    console.error('Failed to save components:', e)
  })
}

// 開いていないページでも、置いてあるもののレイヤーの名前を、部品の新しい名前に合わせる
export const renameOnOtherPages = (
  get: GetStore,
  set: SetStore,
  renames: ComponentRename[]
): void => {
  const { pages, currentPageId } = get()
  const next = pages.map((page) =>
    page.id === currentPageId ? page : renameLayersInPage(page, renames)
  )
  if (next.every((page, i) => page === pages[i])) return
  set({ pages: next })
  savePagesToDB(next).catch((e) => {
    console.error('Failed to save pages:', e)
  })
}

// 要素の色を、いまのボードの明るさと、後ろにあるものの色に合わせる。変わったものがあれば true。
// 文字の白・黒は後ろの色で決まるため、ほかの色が決まってから合わせる
export const settleColors = (get: GetStore, canvas: fabric.Canvas): boolean => {
  const { autoInvertText } = get()
  const background = getBoardColor(get())
  const isPainted = applyThemeColors(canvas, background, autoInvertText)
  const isAdjusted = autoInvertText && adjustDefaultTextColors(canvas, background)
  return isPainted || isAdjusted
}

// 作り直した要素の見た目を、いまのボードの明るさとトークンに合わせる。
// 色の変換は後ろの図形の塗りによっても変わるため、先にトークンの値を入れておく
export const applyCurrentStyles = (get: GetStore, canvas: fabric.Canvas): void => {
  const { tokensData, fabricCanvas } = get()
  const tone = toneOf(getBoardColor(get()))
  resolveTokensOnCanvas(canvas, tokensData, tone, tone)
  settleColors(get, canvas)
  // 自動で決まる図形の中の文字の色は、要素を変えずに変わる
  canvas.getObjects().forEach((obj) => walkObjects(obj, markRedraw))
  // 部品の一覧の絵を描いているとき
  if (canvas !== fabricCanvas) return
  // 文字の大きさなどが変わると、選択の枠と、自動で並べるフレームの中の間隔がずれる
  refitSelection(canvas)
  get().settleFrames()
}

// 文字が変わったとき、元の部品から並べ直す必要があるもの。大きさを決めて置いた、中身を並べる部品が当たる。
// 書いている間は、書いている要素が入れ替わらないよう、終わるまで待つ
export const needsRelayout = (canvas: fabric.Canvas, instance: fabric.Object): boolean =>
  !!instance.data?.size &&
  instance !== getEditingOwner(canvas.getActiveObject()) &&
  hasLayout(instance)

// 文字を変えた部品の大きさを変えたとき、元の部品から組み直す必要があるもの
export const hasResizedText = (instance: fabric.Object): boolean => {
  const { size, overrides } = instance.data ?? {}
  return !!size && Object.values(overrides ?? {}).some(changesText) && !hasLayout(instance)
}

// 部品の中を元の部品から並べ直し、決めた大きさに合わせる
export const relayoutInstances = async (
  get: GetStore,
  canvas: fabric.Canvas,
  instances: fabric.Object[]
): Promise<void> => {
  for (const instance of instances) {
    const definition = get().components.find((c) => c.id === instance.data?.componentId)
    if (!definition) continue
    await rebuildInstance(instance, definition)
    refitAncestors(instance.group?.type === 'group' ? instance.group : null)
  }
  applyCurrentStyles(get, canvas)
}

// 選んでいる部品（同じ部品なら、いくつでも）を、置き方を変えて組み直す
export const rebuildSelected = async (
  get: GetStore,
  changes: Partial<InstancePlacement>,
  isTarget: (instance: fabric.Object) => boolean
): Promise<void> => {
  get().commitEdits()
  const { fabricCanvas: canvas, components } = get()
  const active = getActiveTarget(canvas)
  const instances = getSameInstances(active).filter(isTarget)
  const definition = components.find((c) => c.id === instances[0]?.data?.componentId)
  if (!canvas || !active || !definition) return
  for (const instance of instances) await rebuildInstance(instance, definition, changes)
  applyCurrentStyles(get, canvas)
  canvas.requestRenderAll()
  canvas.fire('object:modified', { target: active })
}

export const placementAt = (
  content: ComponentContent,
  center: Point2D,
  variantId?: string
): InstancePlacement => ({
  id: crypto.randomUUID(),
  left: center.x - content.width / 2,
  top: center.y - content.height / 2,
  angle: 0,
  opacity: 1,
  flipX: false,
  flipY: false,
  variantId,
})

// グループの中の要素も含めた ID。線は、グループの中の図形にもつなげる
const idsWithin = (objects: fabric.Object[]): Set<string> => {
  const all: fabric.Object[] = []
  objects.forEach((root) => walkObjects(root, (o) => all.push(o)))
  return idSetOf(all)
}

// 部品の組み立てを待つ間に、取り消しや別のタブの変更の取り込みがあると、ボードの要素は
// 別のものに入れ替わる。そちらを優先し、部品とその中身が二重に残らないようにする
export const isStillOnBoard = (get: GetStore, objects: fabric.Object[]): boolean => {
  const { fabricCanvas: canvas, isUndoRedoAction } = get()
  const current = new Set(canvas?.getObjects())
  return !isUndoRedoAction && objects.every((o) => current.has(o))
}

// 両端とも roots につながっている線を加え、重なり順に並べる。
// 選ばれなかった線も一緒に部品に含めないと、両端が同じ部品につながって、部品の上を横切ってしまう
export const withInnerConnectors = (
  canvas: fabric.Canvas,
  roots: fabric.Object[]
): fabric.Object[] => {
  const ids = idsWithin(roots)
  const isInner = ({ data }: fabric.Object) =>
    ids.has(data?.connect?.start?.id ?? '') && ids.has(data?.connect?.end?.id ?? '')
  return canvas.getObjects().filter((o) => roots.includes(o) || isInner(o))
}

// 要素を、レイヤーごと取り除く
export const removeObjects = (
  set: SetStore,
  canvas: fabric.Canvas,
  objects: fabric.Object[]
): void => {
  const ids = idSetOf(objects)
  set(({ layers }) => {
    const roots = layers.filter((l) => ids.has(l.objectId)).map((l) => l.id)
    const removed = new Set(roots.flatMap((id) => [id, ...getDescendantIds(id, layers)]))
    return { layers: layers.filter((l) => !removed.has(l.id)) }
  })
  // 待っている間にボードが読み直されると、同じ ID の別の要素に替わっているため、ID でも探す
  const isTarget = (o: fabric.Object) => objects.includes(o) || ids.has(o.data?.id ?? '')
  canvas.remove(...canvas.getObjects().filter(isTarget))
}

interface SwapOptions {
  name: string
  parentId?: string | null
  // 要素を取り除いた後の並びでの、置く重なり順。省くと、いちばん手前の要素があった所に置く
  index?: number
}

// 図形をつなぐ線は、離れた手前にあることが多い。それに合わせると、間にあった要素が部品に隠れるため、数に入れない
const findStackIndex = (all: fabric.Object[], objects: fabric.Object[]): number => {
  const frontmost = objects.filter((o) => !isConnector(o)).pop() ?? objects[objects.length - 1]
  const below = frontmost ? all.slice(0, all.indexOf(frontmost)) : all
  return below.filter((o) => !objects.includes(o)).length
}

// 要素の集まりを、1 つのインスタンスへ置き換える
export const swapForInstance = (
  get: GetStore,
  set: SetStore,
  objects: fabric.Object[],
  instance: fabric.Object,
  { index: savedIndex, ...layer }: SwapOptions
): void => {
  const canvas = get().fabricCanvas
  if (!canvas) return
  const index = savedIndex ?? findStackIndex(canvas.getObjects(), objects)
  const markOf = sharedCarrierId(objects)
  if (markOf) instance.data = { ...instance.data, markOf }
  canvas.discardActiveObject()
  removeObjects(set, canvas, objects)
  canvas.insertAt(instance, index, false)
  relinkConnectors(canvas, idsWithin(objects), instance.data?.id)
  set((s) => ({ layers: [...createLayersFor(instance, layer), ...s.layers] }))
  get().syncLayerOrder()
  applyCurrentStyles(get, canvas)
  selectObjects(canvas, [instance])
}
