import { isInstance } from '../components/nodePaths'
import { captureGeometry, type GeometrySnapshot } from '../geometry/resize'
import type { BindableProp } from './tokenConstants'

// 拡大縮小で値が変わった項目は、トークンとの結び付きを外す。
// 残すと、次にトークンを反映したとき（明暗の切り替えなど）に、元の大きさへ戻ってしまう
export const releaseScaledRefs = (before: GeometrySnapshot): void => {
  const { obj } = before
  // 部品の中身の結び付きは、元の部品が持つ。倍率は、置いた部品の側に控える
  if (isInstance(obj)) return
  before.children.forEach(releaseScaledRefs)
  const refs = obj.data?.tokenRefs
  if (!refs) return
  const after = captureGeometry(obj)
  const isChanged: Partial<Record<BindableProp, boolean>> = {
    fontSize: after.fontSize !== before.fontSize || after.labelFontSize !== before.labelFontSize,
    strokeWidth: after.strokeWidth !== before.strokeWidth,
    cornerRadius: after.rx !== before.rx,
  }
  const kept = Object.entries(refs).filter(([key]) => !isChanged[key as BindableProp])
  obj.data = { ...obj.data, tokenRefs: Object.fromEntries(kept) }
}
