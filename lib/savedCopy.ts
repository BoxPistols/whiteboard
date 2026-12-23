// 書き終える前に閉じたときや、IndexedDB に書けないときに、localStorage へ残す控え。
// 控えた後に別の所で保存された内容（控えを知らない以前の版で描いた分など）を見分けられるよう、
// そのとき知っていた IndexedDB の内容の印を添える

import { readJson, writeJson } from './dom/safeStorage'

// ページや部品
export interface Item {
  id: string
}

// この画面が知っている、IndexedDB の内容
export interface Known {
  // 最後に読めた、または書き終えた内容
  saved?: Item[]
  // 書き始めて、終わったかがまだ分からない内容。保存の番号ごと
  started: Map<number, Item[]>
}

export interface Copy<T> {
  items: T[]
  // Known の内容の印。以前の形の控えと、IndexedDB を読めなかったときの控えには無い
  saved?: string[]
  started?: string[]
}

export type Append<T> = (items: T[], extra: T[]) => T[]

const marks = new WeakMap<Item, string>()

// 同じ内容かを見分けるための、短い印（長さと、全部の文字から作る数）。
// 写真の多いページでは時間がかかるため、控えを読み書きするときにだけ作る
const toMark = (item: Item): string => {
  const known = marks.get(item)
  if (known) return known
  const text = JSON.stringify(item)
  let hash = 0
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  const mark = `${text.length}:${hash}`
  marks.set(item, mark)
  return mark
}

export const writeCopy = (key: string, items: Item[], { saved, started }: Known): Error | null =>
  writeJson(key, {
    items,
    saved: saved?.map(toMark),
    started: [...started.values()].flat().map(toMark),
  } satisfies Copy<Item>)

export const readCopy = <T>(key: string): Copy<T> | null => {
  const raw = readJson(key)
  const copy = (Array.isArray(raw) ? { items: raw } : raw) as Partial<Copy<T>> | null
  return Array.isArray(copy?.items) && copy.items.length > 0 ? (copy as Copy<T>) : null
}

// 控えの続きから始める。控えの知らない内容が保存されていたら、もとの場所にはそちらを置き、
// 控えの側でも変えていたものは、別に加える
export const mergeCopy = <T extends Item>(copy: Copy<T>, saved: T[], append: Append<T>): T[] => {
  const { items, saved: before, started = [] } = copy
  if (!before) return items
  const known = new Set([...before, ...started, ...items.map(toMark)])
  const news = new Map(
    saved.filter((item) => !known.has(toMark(item))).map((item) => [item.id, item])
  )
  if (news.size === 0) return items
  const changed = items.filter((item) => news.has(item.id) && !before.includes(toMark(item)))
  const current = items.map((item) => news.get(item.id) ?? item)
  items.forEach(({ id }) => news.delete(id))
  return append([...current, ...news.values()], changed)
}
