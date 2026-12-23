import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { getStackUnits, type StackUnit } from './boardStack'

export type StackMode = 'front' | 'back' | 'forward' | 'backward'

const reorder = (units: StackUnit[], moving: StackUnit[], mode: StackMode): StackUnit[] => {
  const rest = units.filter((u) => !moving.includes(u))
  if (mode === 'front') return [...rest, ...moving]
  if (mode === 'back') return [...moving, ...rest]
  // 離れたものを選んでいるときは、奥のものを基準に、続けて並べる
  const below = units.indexOf(moving[0])
  const at = Math.min(Math.max(below + (mode === 'forward' ? 1 : -1), 0), rest.length)
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)]
}

// 選んだものの重なり順を変えた後の、all の並び（背面から順）。
// 同じ入れ物の中だけで入れ替え、入れ物ごと選んだとき（フレームなど）は中身ごと動く。
// 入れ物の外のものとは、入れ替えない（一覧に見える順と、ボードの重なりが食い違うため）
export const restack = (
  layers: Layer[],
  roots: fabric.Object[],
  mode: StackMode,
  all: fabric.Object[]
): fabric.Object[] => {
  const selected = new Set(roots)
  const arrange = (parentId: string | null): fabric.Object[] => {
    const units = getStackUnits(all, layers, parentId).map((unit): StackUnit => {
      const { layer, objects } = unit
      const own = objects.filter((o) => o.data?.id === layer?.objectId)
      if (!layer || own.some((o) => selected.has(o))) return unit
      return {
        layer,
        objects: own.length === objects.length ? own : [...own, ...arrange(layer.id)],
      }
    })
    // 中身がすべて選ばれているフォルダは、中で入れ替えるものが無いため、フォルダごと動かす
    const moving = units.filter(({ layer, objects }) =>
      layer?.type === 'FRAME' ? objects.every((o) => selected.has(o)) : selected.has(objects[0])
    )
    return (moving.length > 0 ? reorder(units, moving, mode) : units).flatMap((u) => u.objects)
  }
  return arrange(null)
}
