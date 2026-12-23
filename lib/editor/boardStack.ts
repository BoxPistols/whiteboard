import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { internalsOf } from '../canvas/internals'
import { boxesOverlap, getSceneBox } from '../geometry/absolute'
import { childrenOf, getLayerTree, type LayerTree } from './layerTree'

// ボードの重なりを、レイヤーの入れ子に合わせる。
// 入れ物（フレーム・フォルダ・開いているグループ）の中身は、ボードでも続けて並べる。
// 間にほかの要素が挟まると、一覧に見える順と、ボードの重なりが食い違うため

// 一緒に動く、ひとかたまりの要素
export interface StackUnit {
  // レイヤーの無い要素は null
  layer: Layer | null
  // 中身も含めた要素。背面から順
  objects: fabric.Object[]
}

type Ranks = Map<fabric.Object, number>

const objectOf = (byId: Map<string, fabric.Object>, layer: Layer) => byId.get(layer.objectId)

const indexById = (objects: fabric.Object[]): Map<string, fabric.Object> =>
  new Map(objects.flatMap((o) => (o.data?.id ? [[o.data.id, o] as const] : [])))

const isShownOver = (a: fabric.Object, b: fabric.Object): boolean =>
  a.visible !== false && b.visible !== false && boxesOverlap(getSceneBox(a), getSceneBox(b))

// フレームの裏に回ると、その要素は見えなくなる。ほかの入れ替わりより、これを避ける
const HIDE_COST = 1000

// below が above より奥になるように並べたとき、いまの見え方からどれだけ変わるか
const costOf = (below: StackUnit, above: StackUnit, ranks: Ranks): number => {
  let cost = 0
  below.objects.forEach((b) =>
    above.objects.forEach((a) => {
      if (ranks.get(b)! < ranks.get(a)! || !isShownOver(a, b)) return
      cost += a.data?.type === 'frame' ? HIDE_COST : 1
    })
  )
  return cost
}

const boundsOf = ({ objects }: StackUnit, ranks: Ranks): [number, number] => {
  const all = objects.map((o) => ranks.get(o)!)
  return [all.reduce((a, b) => Math.min(a, b)), all.reduce((a, b) => Math.max(a, b))]
}

// 間にほかのものが挟まっているかたまりを、見え方がなるべく変わらない所にまとめる
const gather = (units: StackUnit[], ranks: Ranks): StackUnit[] => {
  const bounds = new Map(units.map((u) => [u, boundsOf(u, ranks)]))
  const byBottom = [...units].sort((a, b) => bounds.get(a)![0] - bounds.get(b)![0])
  const isGathered = byBottom.every(
    (u, i) => i === 0 || bounds.get(byBottom[i - 1])![1] < bounds.get(u)![0]
  )
  if (isGathered) return byBottom

  const isSplit = (unit: StackUnit): boolean => {
    const [bottom, top] = bounds.get(unit)!
    const isBetween = (o: fabric.Object) => ranks.get(o)! > bottom && ranks.get(o)! < top
    return units.some((other) => other !== unit && other.objects.some(isBetween))
  }
  // 一覧での位置。フレームは枠の、ほかの入れ物は、いちばん手前の中身の位置に出ている
  const rankOf = (unit: StackUnit): number =>
    unit.layer?.type === 'SECTION' ? ranks.get(unit.objects[0])! : bounds.get(unit)![1]
  const placed = byBottom.filter((u) => !isSplit(u))
  byBottom
    .filter(isSplit)
    .sort((a, b) => rankOf(a) - rankOf(b))
    .forEach((unit) => {
      const listed = placed.filter((u) => rankOf(u) < rankOf(unit)).length
      let cost = placed.reduce((sum, u) => sum + costOf(unit, u, ranks), 0)
      let best = { index: 0, cost, distance: listed }
      placed.forEach((below, i) => {
        cost += costOf(below, unit, ranks) - costOf(unit, below, ranks)
        const distance = Math.abs(listed - i - 1)
        if (cost < best.cost || (cost === best.cost && distance < best.distance)) {
          best = { index: i + 1, cost, distance }
        }
      })
      placed.splice(best.index, 0, unit)
    })
  return placed
}

const readUnits = (
  tree: LayerTree,
  byId: Map<string, fabric.Object>,
  parentId: string | null,
  ranks: Ranks
): StackUnit[] =>
  gather(
    childrenOf(tree, parentId).flatMap((layer) => {
      const own = objectOf(byId, layer)
      const inside = readUnits(tree, byId, layer.id, ranks).flatMap((u) => u.objects)
      const objects = own ? [own, ...inside] : inside
      return objects.length > 0 ? [{ layer, objects }] : []
    }),
    ranks
  )

// parentId の入れ物の中のかたまりを、背面から順に返す（null はいちばん外側）
export const getStackUnits = (
  objects: fabric.Object[],
  layers: Layer[],
  parentId: string | null
): StackUnit[] => {
  const ranks: Ranks = new Map(objects.map((o, i) => [o, i]))
  const units = readUnits(getLayerTree(layers), indexById(objects), parentId, ranks)
  if (parentId) return units
  const known = new Set(units.flatMap((u) => u.objects))
  const others = objects.filter((o) => !known.has(o)).map((o) => ({ layer: null, objects: [o] }))
  return others.length > 0 ? gather([...units, ...others], ranks) : units
}

const boardObjects = (canvas: fabric.StaticCanvas): fabric.Object[] =>
  canvas.getObjects().filter((o) => !o.excludeFromExport)

// ボードの要素を order の並び（背面から順）にする。order に無いものは、いまの所に残す
export const applyStack = (canvas: fabric.StaticCanvas, order: fabric.Object[]): void => {
  const ordered = new Set(order)
  let index = 0
  internalsOf(canvas)._objects = canvas
    .getObjects()
    .map((o) => (ordered.has(o) ? order[index++] : o))
}

// objects を、いまの順のまま、anchors のうちいちばん手前のもののすぐ上に置く
export const placeAbove = (
  canvas: fabric.StaticCanvas,
  objects: fabric.Object[],
  anchors: fabric.Object[]
): void => {
  const moved = new Set(objects)
  const all = boardObjects(canvas)
  const rest = all.filter((o) => !moved.has(o))
  const below = new Set(anchors)
  const top = rest.findLastIndex((o) => below.has(o))
  if (top < 0) return
  rest.splice(top + 1, 0, ...all.filter((o) => moved.has(o)))
  applyStack(canvas, rest)
}

// 入れ物に入った要素を、その中身のいちばん手前に置く
const raiseInContainers = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  entered: fabric.Object[]
): void => {
  const ids = new Set(entered.map((o) => o.data?.id))
  const byParent = new Map<string, fabric.Object[]>()
  layers.forEach((l) => {
    if (!l.parentId || !ids.has(l.objectId)) return
    const members = entered.filter((o) => o.data?.id === l.objectId)
    byParent.set(l.parentId, [...(byParent.get(l.parentId) ?? []), ...members])
  })
  const { byId } = getLayerTree(layers)
  byParent.forEach((objects, parentId) => {
    const all = boardObjects(canvas)
    const own = all.filter((o) => o.data?.id === byId.get(parentId)?.objectId)
    const others = getStackUnits(all, layers, parentId).flatMap((u) => u.objects)
    placeAbove(
      canvas,
      objects,
      [...own, ...others].filter((o) => !objects.includes(o))
    )
  })
}

// 入れ物からいちばん外側へ出た要素を、いた入れ物の中身のすぐ手前に置く
export const leaveContainers = (
  canvas: fabric.StaticCanvas,
  before: Layer[],
  after: Layer[],
  moved: fabric.Object[]
): void => {
  const parentIdIn = (layers: Layer[], obj: fabric.Object) =>
    layers.find((l) => l.objectId === obj.data?.id)?.parentId
  const left = moved.filter((o) => parentIdIn(before, o) && !parentIdIn(after, o))
  new Set(left.map((o) => parentIdIn(before, o))).forEach((parentId) => {
    const objects = left.filter((o) => parentIdIn(before, o) === parentId)
    const unit = getStackUnits(boardObjects(canvas), before, null).find((u) =>
      objects.some((o) => u.objects.includes(o))
    )
    placeAbove(canvas, objects, unit?.objects ?? [])
  })
}

// 入れ物の中身を続けて並べる。entered は、いま足した・入れた要素
export const tidyStack = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  entered: fabric.Object[] = []
): void => {
  if (entered.length > 0) raiseInContainers(canvas, layers, entered)
  const all = boardObjects(canvas)
  const order = getStackUnits(all, layers, null).flatMap((u) => u.objects)
  if (order.some((o, i) => o !== all[i])) applyStack(canvas, order)
}
