import type { ObjectProperties } from '../store'
import type { BindableProp } from './tokenConstants'

// 選んでいる要素の、その項目にトークンを使えるか
export const canUseToken = (props: ObjectProperties | null, prop: BindableProp): boolean =>
  !!props?.bindable?.includes(prop)
