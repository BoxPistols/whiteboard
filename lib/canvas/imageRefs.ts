import type { SerializedObject } from '../editor/objectGraph'
import type { SerializedCanvas } from './serialize'

const REF_PREFIX = 'image-ref:'
// これより短い画像は、置き換えても容量がほとんど変わらない
const MIN_LENGTH = 2000

const keyBySource = new Map<string, string>()
const sourceByKey = new Map<string, string>()

const refOf = (src: string): string => {
  const known = keyBySource.get(src)
  if (known) return known
  const key = `${REF_PREFIX}${keyBySource.size}`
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

// 履歴に同じ画像のデータを何度も持たないよう、本体を別に控えて参照へ置き換える
export const detachImages = (json: SerializedCanvas): SerializedCanvas => ({
  ...json,
  objects: mapSources(json.objects ?? [], (src) =>
    src.startsWith('data:') && src.length > MIN_LENGTH ? refOf(src) : src
  ),
})

export const attachImages = (json: SerializedCanvas): SerializedCanvas => ({
  ...json,
  objects: mapSources(json.objects ?? [], (src) => sourceByKey.get(src) ?? src),
})
