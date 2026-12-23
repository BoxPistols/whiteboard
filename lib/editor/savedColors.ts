import { BASIC_SWATCHES, SWATCH_COLUMNS } from './swatches'

const RECENT_KEY = 'twb-recent-colors'
// 以前の版で利用者が登録した色。引き続き使えるようにする
const CUSTOM_KEY = 'custom-colors'
const FAVORITE_KEY = 'favorite-colors'
const MAX_COLORS = SWATCH_COLUMNS * 2

const readList = (key: string): unknown[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const valueOf = (entry: unknown): string | null => {
  if (typeof entry === 'string') return entry
  const value = (entry as { value?: unknown } | null)?.value
  return typeof value === 'string' ? value : null
}

const isSame = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

const unique = (colors: string[]): string[] =>
  colors.filter((color, i) => colors.findIndex((c) => isSame(c, color)) === i)

// 最近使った色と、以前に登録した色（新しい順）
export const loadSavedColors = (): string[] => {
  const colors = [RECENT_KEY, CUSTOM_KEY, FAVORITE_KEY]
    .flatMap(readList)
    .map(valueOf)
    .filter((color): color is string => !!color)
  return unique(colors).slice(0, MAX_COLORS)
}

// 見本に無い色を使ったら、次からすぐ選べるように覚える
export const rememberColor = (color: string): void => {
  if (!color || BASIC_SWATCHES.some((s) => isSame(s.value, color))) return
  const recent = readList(RECENT_KEY)
    .map(valueOf)
    .filter((c): c is string => !!c)
  try {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify(unique([color, ...recent]).slice(0, SWATCH_COLUMNS))
    )
  } catch (e) {
    console.error('Failed to save recent colors:', e)
  }
}
