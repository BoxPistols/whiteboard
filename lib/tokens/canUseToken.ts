import { hasValue } from '../editor/selectionValues'
import type { ObjectProperties } from '../store'
import type { BindableProp } from './tokenConstants'

// 選んでいる要素の、その項目にトークンを使えるか。
// 部品の見た目は元の部品で、付箋の色は専用の色で決めるため、ここからは変えられない
export const canUseToken = (props: ObjectProperties | null, prop: BindableProp): boolean =>
  !!props &&
  !props.componentId &&
  hasValue(props, prop) &&
  !(props.kind === 'sticky' && prop === 'fill')
