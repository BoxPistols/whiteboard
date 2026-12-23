import type { fabric } from 'fabric'
import type { InstanceOverrides, NodeOverride } from './componentTypes'

const hasValue = (override: NodeOverride): boolean =>
  Object.values(override).some((value) => value !== undefined)

// 上書きを1つ加える。値を消して何も残らなくなった要素は、変えていないものとして取り除く
export const mergeOverride = (
  overrides: InstanceOverrides = {},
  nodeKey: string,
  patch: NodeOverride
): InstanceOverrides | undefined => {
  const merged = { ...overrides, [nodeKey]: { ...overrides[nodeKey], ...patch } }
  const entries = Object.entries(merged).filter(([, override]) => hasValue(override))
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

// 置いた先で、元の部品から変えた所があるか（文字・色・大きさ）
export const hasInstanceChanges = ({ data }: fabric.Object): boolean =>
  !!data?.size ||
  (data?.styleScale ?? 1) !== 1 ||
  Object.values(data?.overrides ?? {}).some(hasValue)
