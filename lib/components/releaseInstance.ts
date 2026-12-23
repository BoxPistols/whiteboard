import type { fabric } from 'fabric'
import type { InstanceSize } from './componentTypes'
import { mergeOverride, recordResizeWithin } from './instanceChanges'
import { foldLegacyKeys } from './legacyOverrides'
import { assignIds, splitNestedKey } from './nodePaths'

// 切り離す部品に加えていた変更のうち、中の部品に及ぶものを、その部品自身の変更として残す。
// 残さないと、中の部品の元を次に直したときに、変えた所が戻ってしまう
export const handDownChanges = (instance: fabric.Object): void => {
  const { overrides = {}, size, styleScale = 1 } = instance.data ?? {}
  Object.entries(foldLegacyKeys(instance, overrides)).forEach(([key, override]) => {
    const nested = splitNestedKey(instance, key)
    if (!nested) return
    const { inner, innerKey } = nested
    const merged = mergeOverride(inner.data?.overrides, innerKey, override)
    inner.data = { ...inner.data, overrides: merged }
  })
  if (styleScale !== 1) recordResizeWithin(instance, styleScale)
  if (size) recordResizeWithin(instance, undefined, Object.keys(size) as (keyof InstanceSize)[])
}

// インスタンスを、元の部品とつながりのない通常のグループにする。
// グループの中にはフレームを置けないため、フレームだったものは、ふつうの図形になる
export const releaseInstance = (instance: fabric.Object): void => {
  handDownChanges(instance)
  const { id, nodeId, lockAspect } = instance.data ?? {}
  instance.data = {
    id,
    ...(nodeId && { nodeId }),
    ...(lockAspect !== undefined && { lockAspect }),
  }
  const children = (instance as fabric.Group).getObjects()
  children.forEach((child) => {
    const { frame, ...data } = child.data ?? {}
    if (frame) child.data = data
  })
  assignIds(children)
}
