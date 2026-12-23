// localStorage の読み書き。容量がいっぱいのときや、ブラウザの設定で保存を禁じられているときは、
// 触れただけで例外になる。ここで受け止めて、残せなくても、その場の操作は終えられるようにする

// 書けない理由。容量が足りない・書くことを禁じられているなど
export type WriteError = 'full' | 'blocked'

const FULL_ERROR_NAMES = new Set(['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'])

// IndexedDB の1件の上限を超えたとき。専用の名前が無く、文面でしか見分けられない
const TOO_LARGE = /too large/

// 大きすぎて1つの文字列に収まらないとき（RangeError）も、容量の問題として扱う
const isFull = (error: unknown): boolean =>
  error instanceof RangeError ||
  (error instanceof DOMException &&
    (FULL_ERROR_NAMES.has(error.name) || TOO_LARGE.test(error.message)))

export const toWriteError = (error: unknown): WriteError => (isFull(error) ? 'full' : 'blocked')

const attempt = <T>(action: () => T, fallback: T): T => {
  try {
    return action()
  } catch {
    return fallback
  }
}

export const readItem = (key: string): string | null =>
  attempt(() => localStorage.getItem(key), null)

// 無いときと、壊れていて読めないときは null
export const readJson = (key: string): unknown =>
  attempt<unknown>(() => JSON.parse(localStorage.getItem(key) ?? 'null'), null)

export const listKeys = (): string[] =>
  attempt(
    () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? []).flat(),
    []
  )

export const removeItem = (key: string): void =>
  attempt(() => localStorage.removeItem(key), undefined)

const write = (key: string, toText: () => string): Error | null => {
  try {
    localStorage.setItem(key, toText())
    return null
  } catch (error) {
    console.warn(`Failed to write "${key}" to localStorage:`, error)
    return error as Error
  }
}

// 書けなかったときは、そのときの例外を返す
export const writeItem = (key: string, value: string): Error | null => write(key, () => value)

export const writeJson = (key: string, value: unknown): Error | null =>
  write(key, () => JSON.stringify(value))
