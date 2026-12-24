import type { SerializedObject } from '../editor/objectGraph'
import type { SerializedCanvas } from './serialize'

const REF_PREFIX = 'image-ref:'
// これより短い画像は、置き換えても容量がほとんど変わらない
const MIN_LENGTH = 2000

const keyBySource = new Map<string, string>()
const sourceByKey = new Map<string, string>()
// 控えを消した後も、残っている記録の名前と重ならないよう、数え続ける
let nextNumber = 0

const refOf = (src: string): string => {
  const known = keyBySource.get(src)
  if (known) return known
  const key = `${REF_PREFIX}${nextNumber}`
  nextNumber += 1
  keyBySource.set(src, key)
  sourceByKey.set(key, src)
  return key
}

const mapSources = (objects: SerializedObject[], convert: (src: string) => string) =>
  objects.map(
    (o): SerializedObject => ({
      ...o,
      ...(typeof o.src === 'string' && { src: convert(o.src) }),
      ...(o.objects && { objects: mapSources(o.objects, convert) }),
    })
  )

// 履歴に同じ画像のデータを何度も持たないよう、本体を別に控えて参照へ置き換える。
// 使っている控えの名前も返す
export const detachImages = (
  json: SerializedCanvas
): { json: SerializedCanvas; imageKeys: string[] } => {
  const keys = new Set<string>()
  const detach = (src: string): string => {
    if (!src.startsWith('data:') || src.length <= MIN_LENGTH) return src
    const key = refOf(src)
    keys.add(key)
    return key
  }
  const objects = mapSources(json.objects ?? [], detach)
  return { json: { ...json, objects }, imageKeys: [...keys] }
}

export const attachImages = (json: SerializedCanvas): SerializedCanvas => ({
  ...json,
  objects: mapSources(json.objects ?? [], (src) => sourceByKey.get(src) ?? src),
})

// 渡した名前のほかの控えを消す（消した写真のデータを、メモリに残し続けないため）
export const keepOnlyImages = (imageKeys: string[]): void => {
  const used = new Set(imageKeys)
  sourceByKey.forEach((src, key) => {
    if (used.has(key)) return
    sourceByKey.delete(key)
    keyBySource.delete(src)
  })
}
