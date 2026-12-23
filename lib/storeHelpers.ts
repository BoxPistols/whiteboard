import type { Layer } from '@/types'
import type { fabric } from 'fabric'
import { savePagesToDB } from './storage'
import { stringifyCanvas } from './canvas/serialize'
import { releaseFromGroup } from './groups/containers'

export { CANVAS_SERIALIZE_PROPS } from './canvas/serializeProps'

// `#rgb` / `#rrggbb` / `rgb(..)` から輝度を推定しダーク背景か判定。
// autoInvertText で「現在の背景は暗いか？」を決めるためだけの簡易実装。
export const isBackgroundDark = (color: string): boolean => {
  if (!color) return true
  const c = color.trim().toLowerCase()
  let r = 0
  let g = 0
  let b = 0
  if (c.startsWith('#')) {
    const hex = c.slice(1)
    if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16)
      g = parseInt(hex[1] + hex[1], 16)
      b = parseInt(hex[2] + hex[2], 16)
    } else if (hex.length === 6) {
      r = parseInt(hex.slice(0, 2), 16)
      g = parseInt(hex.slice(2, 4), 16)
      b = parseInt(hex.slice(4, 6), 16)
    } else {
      return true
    }
  } else if (c.startsWith('rgb')) {
    const nums = c.match(/\d+(\.\d+)?/g)
    if (!nums || nums.length < 3) return true
    r = Number(nums[0])
    g = Number(nums[1])
    b = Number(nums[2])
  } else {
    return true
  }
  // ITU-R BT.601 相当の輝度。0.5 を閾値にダーク判定
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance < 0.5
}

// store.ts(モノリス) が抱えていた、ストア状態に依存しない純粋／パラメータ化済みヘルパー群。
// layers/pages/history/canvas の各アクション（および将来のスライス）が共有するため、
// 中立モジュールへ集約。store.ts への import は型のみ（実行時 erase）で値依存は持たないため
// 循環依存は発生しない（依存方向は store → storeHelpers の一方向）。

// ページ（store 内部型）。canvasData は base64 画像を含むため数MBに達しうる。
export interface Page {
  id: string
  name: string
  canvasData: string | null
  layers: Layer[]
  notes?: string
}

// 現在ページの layers（必要なら canvasData も）を更新し、IndexedDB へ非同期保存する。
export const persistLayersToStorage = (
  state: {
    pages: Page[]
    currentPageId: string
  },
  updatedLayers: Layer[],
  canvasData?: string | null,
  actionName?: string
): { layers: Layer[]; pages: Page[] } => {
  const updatedPages = state.pages.map((page) =>
    page.id === state.currentPageId
      ? { ...page, layers: updatedLayers, ...(canvasData !== undefined && { canvasData }) }
      : page
  )

  if (typeof window !== 'undefined') {
    savePagesToDB(updatedPages).catch((error) => {
      console.error(`Failed to save ${actionName || 'layer change'}:`, error)
    })
  }

  return { layers: updatedLayers, pages: updatedPages }
}

// ツリーを深さ優先で平坦化（レイヤーパネル表示順=z-order）
export function flattenLayerTree(layers: Layer[]): Layer[] {
  const ids = new Set(layers.map((l) => l.id))
  const byParent = new Map<string | null, Layer[]>()
  layers.forEach((l) => {
    // 親を失ったレイヤーは、消えてしまわないよう最上位として扱う
    const key = l.parentId && ids.has(l.parentId) ? l.parentId : null
    byParent.set(key, [...(byParent.get(key) ?? []), l])
  })
  const emit = (parentId: string | null): Layer[] =>
    (byParent.get(parentId) ?? []).flatMap((l) => [l, ...emit(l.id)])
  return emit(null)
}

// フォルダ既定名のプレフィックス（ハードコード禁止のため定数化）
export const FOLDER_NAME_PREFIX = 'フォルダ'

// 次のフォルダ既定名を採番する。
// 「該当プレフィックスで始まる件数 + 1」だと、既存フォルダをリネームした瞬間に
// 件数が減って番号が衝突する（同名フォルダができる）。末尾数字の最大値から
// 採番することでリネーム後も衝突しない。
export const nextFolderName = (layers: Layer[]): string => {
  const re = new RegExp(`^${FOLDER_NAME_PREFIX}\\s*(\\d+)$`)
  let max = 0
  for (const l of layers) {
    if (l.type !== 'FRAME') continue
    const m = l.name.match(re)
    if (m) max = Math.max(max, parseInt(m[1], 10))
  }
  return `${FOLDER_NAME_PREFIX} ${max + 1}`
}

// 子孫レイヤーIDを再帰的に取得
export function getDescendantIds(layerId: string, layers: Layer[]): string[] {
  const children = layers.filter((l) => l.parentId === layerId)
  return children.flatMap((child) => [child.id, ...getDescendantIds(child.id, layers)])
}

// フレームは中の要素より背面に描くため、重なり順の上では子の後ろに回す
const placeFramesBehind = (ordered: Layer[]): Layer[] => {
  if (!ordered.some((l) => l.type === 'SECTION')) return ordered
  const ids = new Set(ordered.map((l) => l.id))
  const isRoot = (l: Layer) => !l.parentId || !ids.has(l.parentId)
  const emit = (layer: Layer): Layer[] => {
    const children = ordered.filter((l) => l.parentId === layer.id).flatMap(emit)
    return layer.type === 'SECTION' ? [...children, layer] : [layer, ...children]
  }
  return ordered.filter(isRoot).flatMap(emit)
}

// レイヤーのパネル表示順（先頭=最前面）に合わせて fabric の z-order を同期する。
// FRAME（フォルダ）等 canvas オブジェクトを持たないレイヤーはインデックス空間から
// 除外し、実オブジェクトだけを詰めて moveTo する。これをしないと length にフレームが
// 混ざり、フレーム混在時に重なり順がズレる（CodeRabbit 指摘）。
// objectId→object の Map を一度だけ構築して O(n) で解決する（getObjects().find の O(n^2) 回避）。
export const syncFabricZOrder = (fabricCanvas: fabric.Canvas, orderedLayers: Layer[]): void => {
  const byId = new Map<string, fabric.Object>()
  for (const obj of fabricCanvas.getObjects()) {
    const oid = obj.data?.id
    if (oid) byId.set(oid, obj)
  }
  const objectsInOrder = placeFramesBehind(orderedLayers)
    .map((l) => byId.get(l.objectId))
    .filter((o): o is fabric.Object => !!o)
  // 先頭(パネル最上)=最前面 → 末尾の canvas index を割り当てる
  objectsInOrder.forEach((obj, i) => {
    fabricCanvas.moveTo(obj, objectsInOrder.length - 1 - i)
  })
}

// children を parentId と並び順から作り直す。変化の無いレイヤーは同じ参照のまま返す（履歴の重複判定に使うため）
export const refreshChildren = (layers: Layer[]): Layer[] => {
  const byParent = new Map<string, string[]>()
  layers.forEach((l) => {
    if (l.parentId) byParent.set(l.parentId, [...(byParent.get(l.parentId) ?? []), l.id])
  })
  return layers.map((l) => {
    const next = byParent.get(l.id) ?? []
    const current = l.children ?? []
    const isSame = next.length === current.length && next.every((id, i) => id === current[i])
    return isSame ? l : { ...l, children: next }
  })
}

// レイヤーの並びを実際の重なり順（前面が先頭）へ揃える。
// canvas 側だけが変わる操作（最前面へ、旧データの読み込み等）の後に呼び、両者のズレをなくす。
export const sortLayersByCanvas = (fabricCanvas: fabric.Canvas, layers: Layer[]): Layer[] => {
  const ranks = new Map<string, number>()
  let index = 0
  const visit = (obj: fabric.Object) => {
    if (obj.type === 'group') (obj as fabric.Group).getObjects().forEach(visit)
    if (obj.data?.id) ranks.set(obj.data.id, index)
    index += 1
  }
  fabricCanvas.getObjects().forEach(visit)

  const byParent = new Map<string | null, Layer[]>()
  const ids = new Set(layers.map((l) => l.id))
  layers.forEach((l) => {
    const key = l.parentId && ids.has(l.parentId) ? l.parentId : null
    byParent.set(key, [...(byParent.get(key) ?? []), l])
  })
  // フォルダは、中身のうち最前面のものを位置とみなす。ボードに何も無いもの（空のフォルダ）は null
  const rankOf = (layer: Layer): number | null => {
    const own = ranks.get(layer.objectId)
    if (own !== undefined) return own
    const inside = (byParent.get(layer.id) ?? []).flatMap((child) => rankOf(child) ?? [])
    return inside.length > 0 ? Math.max(...inside) : null
  }
  const result: Layer[] = []
  const emit = (parentId: string | null) => {
    // 空のフォルダは、いますぐ下にあるものに付けて動かす
    let below = -1
    const siblings = (byParent.get(parentId) ?? [])
      .map((layer) => ({ layer, own: rankOf(layer) }))
      .reduceRight<{ layer: Layer; rank: number }[]>((all, { layer, own }) => {
        below = own ?? below
        return [{ layer, rank: below }, ...all]
      }, [])
    siblings.sort((a, b) => b.rank - a.rank)
    siblings.forEach(({ layer }) => {
      result.push(layer)
      emit(layer.id)
    })
  }
  emit(null)
  return refreshChildren(result)
}

// fabricCanvasからobjectIdでオブジェクトを検索（直下→グループ内。入れ子の深さは問わない）
export const findFabricObject = (
  fabricCanvas: fabric.Canvas,
  objectId: string
): fabric.Object | null => {
  let level: fabric.Object[] = fabricCanvas.getObjects()
  while (level.length > 0) {
    const found = level.find((o) => o.data?.id === objectId)
    if (found) return found
    level = level.flatMap((o) => (o.type === 'group' ? (o as fabric.Group).getObjects() : []))
  }
  return null
}

// fabricCanvasからcanvasDataを取得するヘルパー関数
export const getCanvasData = (
  fabricCanvas: fabric.Canvas | null,
  currentCanvasData: string | null
): string | null => {
  if (!fabricCanvas) return currentCanvasData
  try {
    return stringifyCanvas(fabricCanvas)
  } catch (error) {
    console.error('Failed to serialize canvas:', error)
    return currentCanvasData
  }
}

// レイヤーに対応する要素を取り除く
export function removeFabricObject(canvas: fabric.Canvas, objectId: string): void {
  const obj = findFabricObject(canvas, objectId)
  if (!obj) return
  if (obj.group?.type === 'group') releaseFromGroup(canvas, obj)
  else canvas.remove(obj)
}
