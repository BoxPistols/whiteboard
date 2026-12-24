import type { Layer } from '@/types'
import { ancestorsOf, getLayerTree, pickOutermost } from './layerTree'

export interface RestoredBoard {
  // 復元の前と後のレイヤー
  before: Layer[]
  after: Layer[]
  // 復元の前に開いていたグループ（外側から順）
  openGroupIds: string[]
  // 戻した変更を記録したときに選んでいた要素
  changedIds: string[]
  // 復元の直前に選んでいた要素
  selectedIds: string[]
  // 部品の編集中に、対象から外れている要素
  outsideIds?: string[]
}

export interface RestoredSelection {
  objectIds: string[]
  // 選ぶ要素を直接操作できるように、開き直すグループ（外側から順）
  openGroupIds: string[]
}

// 要素を包んでいるグループ（外側から順）
const groupsAround = (layers: Layer[], layer: Layer): string[] =>
  ancestorsOf(getLayerTree(layers), layer)
    .filter((l) => l.type === 'GROUP')
    .map((l) => l.objectId)
    .reverse()

const sharedLength = (a: string[], b: string[]): number => {
  const end = a.findIndex((id, i) => id !== b[i])
  return end < 0 ? a.length : end
}

const isUsable = (layer: Layer): boolean => layer.type !== 'FRAME' && layer.visible && !layer.locked

// openIds のグループを開いているときに、ボードで直接選べる要素
const listReachable = (layers: Layer[], openIds: string[]): Layer[] =>
  layers.filter((l) => {
    if (!isUsable(l) || openIds.includes(l.objectId)) return false
    const groups = groupsAround(layers, l)
    return sharedLength(groups, openIds) === groups.length
  })

// 復元後にも、同じ順で開き直せるグループ
const listReopenable = (layers: Layer[], openIds: string[]): string[] =>
  openIds.reduce<string[]>((path, id) => {
    const layer = layers.find((l) => l.objectId === id)
    if (layer?.type !== 'GROUP' || !isUsable(layer)) return path
    const groups = groupsAround(layers, layer)
    const isNext = groups.length === path.length && sharedLength(groups, path) === path.length
    return isNext ? [...path, id] : path
  }, [])

// 取り消し・やり直しの後に選ぶもの。いま直したものが分かり、続けて Delete などを押しても
// 関係の無い要素を消さないよう、次の順で最初に見つかったものにする:
// 変えた要素 → 復元で現れた要素 → 復元の前から選んでいた要素
export const pickRestoredSelection = ({
  before,
  after,
  openGroupIds,
  changedIds,
  selectedIds,
  outsideIds = [],
}: RestoredBoard): RestoredSelection => {
  const layerOf = new Map(after.map((l) => [l.objectId, l]))
  const outside = new Set(outsideIds)
  const reopenable = listReopenable(after, openGroupIds)

  // 閉じているグループの中の要素は、そのグループごと選ぶ
  const select = (ids: string[]): RestoredSelection | null => {
    const found = ids.flatMap((id) => {
      const layer = layerOf.get(id)
      return layer ? [{ id, groups: groupsAround(after, layer) }] : []
    })
    const depth = Math.min(...found.map(({ groups }) => sharedLength(groups, reopenable)))
    const objectIds = new Set(found.map(({ id, groups }) => groups[depth] ?? id))
    const usable = [...objectIds].filter((id) => {
      const layer = layerOf.get(id)
      return !!layer && isUsable(layer) && !outside.has(id)
    })
    return usable.length > 0
      ? { objectIds: usable, openGroupIds: reopenable.slice(0, depth) }
      : null
  }

  // 隠していた要素やロックしていた要素も、選べるようになったら、現れたものとして数える
  const known = new Set(listReachable(before, openGroupIds).map((l) => l.objectId))
  const appeared = listReachable(after, reopenable).filter((l) => !known.has(l.objectId))
  const appearedIds = pickOutermost(
    getLayerTree(after),
    appeared.map((l) => l.id)
  ).map((l) => l.objectId)

  return (
    select(changedIds) ??
    select(appearedIds) ??
    select(selectedIds) ?? { objectIds: [], openGroupIds: reopenable }
  )
}
