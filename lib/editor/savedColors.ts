import { readJson, writeJson } from '../dom/safeStorage'
import { BASIC_SWATCHES, SWATCH_COLUMNS } from './swatches'

const RECENT_KEY = 'twb-recent-colors'
// 以前の版で利用者が登録した色。引き続き使えるようにする
const REGISTERED_KEYS = ['custom-colors', 'favorite-colors']

const valueOf = (entry: unknown): string | null => {
  if (typeof entry === 'string') return entry
  const value = (entry as { value?: unknown } | null)?.value
  return typeof value === 'string' ? value : null
}

const isSame = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

const unique = (colors: string[]): string[] =>
  colors.filter((color, i) => colors.findIndex((c) => isSame(c, color)) === i)

const readColors = (key: string): string[] => {
  const saved = readJson(key)
  return (Array.isArray(saved) ? saved : []).map(valueOf).filter((c): c is string => !!c)
}

export interface SavedColors {
  // 新しい順
  recent: string[]
  // 以前の版で登録した色。数が多くても、選べなくならないようにすべて入れる
  registered: string[]
}

export const loadSavedColors = (): SavedColors => ({
  recent: unique(readColors(RECENT_KEY)),
  registered: unique(REGISTERED_KEYS.flatMap(readColors)),
})

// 見本に無い色を使ったら、次からすぐ選べるように覚える
export const rememberColor = (color: string): void => {
  if (!color || BASIC_SWATCHES.some((s) => isSame(s.value, color))) return
  writeJson(RECENT_KEY, unique([color, ...readColors(RECENT_KEY)]).slice(0, SWATCH_COLUMNS))
}
