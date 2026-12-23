import type { Layer } from '@/types'

// 中に別のレイヤーを入れられる種類
const CONTAINER_TYPES = new Set<Layer['type']>(['FRAME', 'GROUP', 'SECTION'])
// 行の上下の端。ここに落とすと前後に入る。中央に落とすと、入れ物の行ではその中に入り、
// ほかの行では、2つをまとめた新しいフォルダになる
const CONTAINER_EDGE_RATIO = 0.25
const MERGE_EDGE_RATIO = 0.3

// レイヤーの親子関係の索引
export interface LayerTree {
  byId: Map<string, Layer>
  // 親のID（最上位は null）ごとの子。先頭が最前面
  children: Map<string | null, Layer[]>
}

// 一覧に見えている1行
export interface LayerRowData {
  layer: Layer
  depth: number
  hasChildren: boolean
}

export type DropZone = 'above' | 'below' | 'inside' | 'merge'

// レイヤーを置く場所。index は、動かすレイヤーを除いた兄弟の中での位置
export interface LayerPlace {
  parentId: string | null
  index: number
}

// ドラッグで落とす場所
export interface DropPlace extends LayerPlace {
  // 目印を出す行と、その行のどこに、どの段で出すか
  rowId: string
  zone: DropZone
  depth: number
}

const trees = new WeakMap<Layer[], LayerTree>()

// 索引は、同じ並びに対して一度だけ作る（layers は変えるたびに作り直されるため、控えておける）
export const getLayerTree = (layers: Layer[]): LayerTree => {
  const known = trees.get(layers)
  if (known) return known
  const byId = new Map(layers.map((l) => [l.id, l]))
  const children: LayerTree['children'] = new Map()
  layers.forEach((l) => {
    // 親を失ったレイヤーは、見えなくならないよう最上位として扱う
    const parentId = l.parentId && byId.has(l.parentId) ? l.parentId : null
    const siblings = children.get(parentId)
    if (siblings) siblings.push(l)
    else children.set(parentId, [l])
  })
  const tree = { byId, children }
  trees.set(layers, tree)
  return tree
}

export const childrenOf = (tree: LayerTree, parentId: string | null): Layer[] =>
  tree.children.get(parentId) ?? []

export const parentOf = (tree: LayerTree, layer: Layer): Layer | undefined =>
  layer.parentId ? tree.byId.get(layer.parentId) : undefined

// 近い親から順に
export const ancestorsOf = (tree: LayerTree, layer: Layer): Layer[] => {
  const parent = parentOf(tree, layer)
  return parent ? [parent, ...ancestorsOf(tree, parent)] : []
}

// parentId のレイヤーに当たるフレーム。フォルダは所属だけをまとめるものなので、その外側まで見る。
// 途中にグループがあれば、その要素はグループの中のものなので undefined
export const frameLayerAt = (
  tree: LayerTree,
  parentId: string | null | undefined
): Layer | undefined => {
  const parent = parentId ? tree.byId.get(parentId) : undefined
  if (parent?.type === 'FRAME') return frameLayerAt(tree, parent.parentId)
  return parent?.type === 'SECTION' ? parent : undefined
}

export const isExpanded = (layer: Layer): boolean => layer.expanded ?? true

// いちばん外側に並ぶレイヤー。
// 部品の編集中は、編集を始める前からあった要素（outsideIds）を除き、その部品の中身だけにする
const rootsOf = (tree: LayerTree, outsideIds?: string[]): Layer[] => {
  const roots = childrenOf(tree, null)
  if (!outsideIds) return roots
  const outside = new Set(outsideIds)
  // フォルダはボードに実体が無く outsideIds に入らないため、中身を見て決める
  const isShown = (layer: Layer): boolean =>
    layer.type === 'FRAME' ? childrenOf(tree, layer.id).some(isShown) : !outside.has(layer.objectId)
  return roots.filter(isShown)
}

// 一覧に見えている行を上から順に返す（閉じた入れ物の中は含めない）
export const getVisibleRows = (tree: LayerTree, outsideIds?: string[]): LayerRowData[] => {
  const rows: LayerRowData[] = []
  const visit = (siblings: Layer[], depth: number) =>
    siblings.forEach((layer) => {
      const children = childrenOf(tree, layer.id)
      rows.push({ layer, depth, hasChildren: children.length > 0 })
      if (isExpanded(layer)) visit(children, depth + 1)
    })
  visit(rootsOf(tree, outsideIds), 0)
  return rows
}

// 指定したレイヤーを一覧の順で返す。入れ物ごと選ばれている中身は、入れ物に含まれるため除く
export const pickOutermost = (tree: LayerTree, ids: string[]): Layer[] => {
  const picked = new Set(ids)
  const visit = (parentId: string | null): Layer[] =>
    childrenOf(tree, parentId).flatMap((l) => (picked.has(l.id) ? [l] : visit(l.id)))
  return visit(null)
}

const isInside = (tree: LayerTree, id: string, containerId: string): boolean => {
  const layer = tree.byId.get(id)
  return !!layer && ancestorsOf(tree, layer).some((l) => l.id === containerId)
}

// 選択に足す・外す。入れ物とその中身は一緒に選ばず、後から押したほうを残す
export const toggleSelected = (tree: LayerTree, ids: string[], id: string): string[] => {
  if (ids.includes(id)) return ids.filter((other) => other !== id)
  const kept = ids.filter((other) => !isInside(tree, id, other) && !isInside(tree, other, id))
  return pickOutermost(tree, [...kept, id]).map((l) => l.id)
}

// 一覧の fromId から toId までを選ぶ。入れ物を含むときは、その中身の行は数えない
export const selectBetween = (
  tree: LayerTree,
  rows: LayerRowData[],
  fromId: string,
  toId: string
): string[] => {
  const ids = rows.map((r) => r.layer.id)
  const ends = [ids.indexOf(fromId), ids.indexOf(toId)]
  return pickOutermost(tree, ids.slice(Math.min(...ends), Math.max(...ends) + 1)).map((l) => l.id)
}

const hasFrame = (tree: LayerTree, layer: Layer): boolean =>
  layer.type === 'SECTION' || childrenOf(tree, layer.id).some((child) => hasFrame(tree, child))

// layer を parent の中に入れられるか
export const canContain = (tree: LayerTree, parent: Layer | undefined, layer: Layer): boolean => {
  if (!parent || !CONTAINER_TYPES.has(parent.type)) return false
  const chain = [parent, ...ancestorsOf(tree, parent)]
  // 自分自身や、自分の中には入れない
  if (chain.some((l) => l.id === layer.id)) return false
  // フレームは、グループや別のフレームの中には入れない
  return !hasFrame(tree, layer) || chain.every((l) => l.type === 'FRAME')
}

// 同じ入れ物の中で、1つ手前（-1）か奥（1）へ動かした先。端にあるときは null
export const findStepPlace = (
  tree: LayerTree,
  layer: Layer,
  step: 1 | -1,
  outsideIds?: string[]
): LayerPlace | null => {
  const parentId = parentOf(tree, layer)?.id ?? null
  const siblings = childrenOf(tree, parentId)
  // 部品の編集中は、一覧に出ていない外側の要素を飛ばす（間に入れても、並びが変わって見えないため）
  const shown = parentId ? siblings : rootsOf(tree, outsideIds)
  const next = shown[shown.indexOf(layer) + step]
  if (!next) return null
  const rest = siblings.filter((l) => l !== layer)
  return { parentId, index: rest.indexOf(next) + (step > 0 ? 1 : 0) }
}

// 行の中のどこを指しているか。ratio は、行の上端からの割合。canMerge は、フォルダを作れるか
export const zoneAt = (layer: Layer, ratio: number, canMerge: boolean): DropZone => {
  const isContainer = CONTAINER_TYPES.has(layer.type)
  if (!isContainer && !canMerge) return ratio < 0.5 ? 'above' : 'below'
  const edge = isContainer ? CONTAINER_EDGE_RATIO : MERGE_EDGE_RATIO
  if (ratio < edge) return 'above'
  if (ratio > 1 - edge) return 'below'
  return isContainer ? 'inside' : 'merge'
}

// 一覧の下の余白に落としたときに入る場所。いちばん外側の最後になる
export const findLastPlace = (
  tree: LayerTree,
  ids: string[],
  rows: LayerRowData[]
): DropPlace | null => {
  const moved = pickOutermost(tree, ids)
  const last = rows.findLast((r) => r.depth === 0 && !moved.includes(r.layer))
  if (!last) return null
  const siblings = childrenOf(tree, null).filter((l) => !moved.includes(l))
  return {
    parentId: null,
    index: siblings.indexOf(last.layer) + 1,
    rowId: rows[rows.length - 1].layer.id,
    zone: 'below',
    depth: 0,
  }
}

// ids をその行に落としたときに入る場所（merge では、新しいフォルダを置く場所）。入れられないときは null
export const findDropPlace = (
  tree: LayerTree,
  ids: string[],
  { layer, depth, hasChildren }: LayerRowData,
  zone: DropZone
): DropPlace | null => {
  const moved = pickOutermost(tree, ids)
  const isFirstInside = zone === 'below' && hasChildren && isExpanded(layer)
  const isGoingInside = zone === 'inside' || isFirstInside
  const parent = isGoingInside ? layer : parentOf(tree, layer)
  if (moved.includes(layer)) return null
  if (parent && !moved.every((l) => canContain(tree, parent, l))) return null
  const siblings = childrenOf(tree, parent?.id ?? null).filter((l) => !moved.includes(l))
  return {
    parentId: parent?.id ?? null,
    index: isGoingInside ? 0 : siblings.indexOf(layer) + (zone === 'below' ? 1 : 0),
    rowId: layer.id,
    zone,
    depth: isFirstInside ? depth + 1 : depth,
  }
}
