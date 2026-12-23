import type { fabric } from 'fabric'
import { selectedObjectsOf } from '../editor/objectProps'
import { isInstance } from './nodePaths'

// 選んでいるものがすべて同じ部品なら、その部品を置いたもの。1つでもほかの要素が混じっていれば空
export const getSameInstances = (active: fabric.Object | null | undefined): fabric.Object[] => {
  if (!active) return []
  const selected = selectedObjectsOf(active)
  const componentId = selected[0]?.data?.componentId
  return selected.every((o) => isInstance(o) && o.data?.componentId === componentId) ? selected : []
}
