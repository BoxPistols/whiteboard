import type { fabric } from 'fabric'
import type { ComponentEditSession } from './componentTypes'

// 部品の編集中に対象になる要素を選ぶ。編集のために広げたものと、編集中に足したものだけを扱い、
// ほかの場所には触れない（編集している部品のあった所が、ほかの要素で詰まってしまわないように）
export const editScopeOf = (
  session: ComponentEditSession | null
): ((obj: fabric.Object) => boolean) => {
  const outside = new Set(session?.baselineIds)
  return ({ data }) => !data?.id || !outside.has(data.id)
}
