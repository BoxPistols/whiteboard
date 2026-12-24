import type { Layer } from '@/types'
import type { CanvasStore } from '../store'

const boardOf = ({ history, historyIndex }: CanvasStore) => history[historyIndex]?.board

// 一覧の開閉は見た目だけの状態で、中身を変えたことにはならない。children は parentId から決まる
const isSameLayer = (a: Layer, b: Layer): boolean => {
  const { expanded: _a, children: _childrenA, ...mine } = a
  const { expanded: _b, children: _childrenB, ...theirs } = b
  const keys = new Set([...Object.keys(mine), ...Object.keys(theirs)]) as Set<keyof typeof mine>
  return [...keys].every((key) => mine[key] === theirs[key])
}

const isSameLayers = (a: Layer[], b: Layer[]): boolean =>
  a === b || (a.length === b.length && a.every((layer, i) => isSameLayer(layer, b[i])))

// 描き終えた図形のように、要素の出し入れを伴わない変更が記録されたか（最初の記録は変更ではない）
export const isBoardRecorded = (state: CanvasStore, previous: CanvasStore): boolean =>
  state.historyIndex > 0 && boardOf(state) !== boardOf(previous)

// 利用者がページの中身を変えたか。明暗に合わせて色を決め直しただけのときは、
// いまの記録を置き換えるため（amendHistory）、前の記録が残らない
export const isPageEdited = (state: CanvasStore, previous: CanvasStore): boolean => {
  if (!isSameLayers(state.layers, previous.layers)) return true
  if (!isBoardRecorded(state, previous)) return false
  const before = previous.history[previous.historyIndex]
  return !!before && state.history.includes(before)
}
