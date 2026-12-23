import type { fabric } from 'fabric'
import type { InstanceOverrides } from './componentTypes'
import { findNode, getNodeKey, isLegacyTextKey } from './nodePaths'

// 付箋の背景と本文が別の要素だった頃は、本文のキーに、文字と、文字の色（fill）を持っていた。
// いまの1つの要素への上書きに直す。直した後に変えた値があれば、そちらを使う
export const foldLegacyKeys = (
  group: fabric.Object,
  overrides: InstanceOverrides
): InstanceOverrides => {
  const result: InstanceOverrides = {}
  Object.entries(overrides).forEach(([key, override]) => {
    const target = findNode(group, key)
    const current = target && isLegacyTextKey(target, key) ? getNodeKey(group, target) : null
    if (!current) {
      result[key] = { ...result[key], ...override }
      return
    }
    const { text, fill, fillTone } = override
    result[current] = {
      ...(text !== undefined && { text }),
      ...(fill !== undefined && { textFill: fill, textFillTone: fillTone }),
      ...overrides[current],
    }
  })
  return result
}
