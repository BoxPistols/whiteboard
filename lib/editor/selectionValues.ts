import type { ObjectProperties } from '../store'
import type { PropertyValue } from './applyProperty'

// 選択中の要素の値。要素ごとに違うときは undefined（画面では「混在」と示す）
export const sharedValue = <K extends keyof ObjectProperties>(
  props: ObjectProperties,
  key: K
): ObjectProperties[K] | undefined => (props.mixed?.includes(key) ? undefined : props[key])

// その値を持つ要素が、選択の中にあるか
export const hasValue = (props: ObjectProperties, key: keyof ObjectProperties): boolean =>
  props[key] !== undefined

// 要素ごとの、いまの値から次の値を決める関数にする
export const eachNumber =
  (change: (current: number) => number) =>
  (current: PropertyValue): PropertyValue =>
    change(Number(current))

export const eachColor =
  (change: (current: string) => string) =>
  (current: PropertyValue): PropertyValue =>
    change(String(current))
