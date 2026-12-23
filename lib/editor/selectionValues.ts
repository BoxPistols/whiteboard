import type { ObjectProperties } from '../store'

// 選択中の要素の値。要素ごとに違うときは undefined（画面では「混在」と示す）
export const sharedValue = <K extends keyof ObjectProperties>(
  props: ObjectProperties,
  key: K
): ObjectProperties[K] | undefined => (props.mixed?.includes(key) ? undefined : props[key])

// その値を持つ要素が、選択の中にあるか
export const hasValue = (props: ObjectProperties, key: keyof ObjectProperties): boolean =>
  props[key] !== undefined
