import type { fabric } from 'fabric'
import { isLinearObject } from '../geometry/linear'
import { isTextObject } from '../text/textTypes'
import { BINDABLE_PROPS, type BindableProp } from './tokenConstants'

const isBindable = (key: string): key is BindableProp =>
  (BINDABLE_PROPS as readonly string[]).includes(key)

// 参照を書き込むキー。文字だけの要素の色は fill に、線は軸と矢じりの両方に持つ
export const refKeysFor = (obj: fabric.Object, key: BindableProp): BindableProp[] => {
  if (isTextObject(obj)) return [key === 'textFill' ? 'fill' : key]
  return isLinearObject(obj) && (key === 'fill' || key === 'stroke') ? ['fill', 'stroke'] : [key]
}

// トークンを使わない値に変えた項目の参照を外す。付けたときと同じ組で外さないと、
// 残った参照が、次にトークンを反映したとき（開き直す・明暗の切り替え）に元の色へ戻してしまう
export const dropTokenRefs = (obj: fabric.Object, key: string): void => {
  const refs = obj.data?.tokenRefs
  if (!refs || !isBindable(key)) return
  const removed = new Set<string>(refKeysFor(obj, key))
  const kept = Object.entries(refs).filter(([name]) => !removed.has(name))
  obj.data = { ...obj.data, tokenRefs: Object.fromEntries(kept) }
}
