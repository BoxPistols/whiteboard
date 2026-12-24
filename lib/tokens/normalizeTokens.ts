import { isSafeColor } from '../editor/safeObject'
import type { DesignToken, ModeId, Removable, TokensData, TokenValue } from './tokenTypes'
import {
  createEmptyTokensData,
  TOKEN_LABELS,
  TOKEN_TYPE_LABELS,
  TOKENS_DATA_VERSION,
} from './tokenConstants'
import { isNode } from './dtcgValues'
import { cleanCollectionName, cleanTokenName, uniqueName } from './tokenNames'

const TYPES: unknown[] = Object.keys(TOKEN_TYPE_LABELS)

export const isNamed = (item: unknown): item is { id: string; name: string } & Removable =>
  isNode(item) && typeof item.id === 'string' && typeof item.name === 'string'

const isToken = (item: unknown): item is DesignToken => {
  if (!isNode(item) || !TYPES.includes(item.type) || !isNode(item.values)) return false
  const values = Object.values(item.values)
  return (
    isNamed(item) &&
    values.length > 0 &&
    // 色は、要素にも画面の背景にも使うため、要素の色と同じ決まりで調べる
    values.every((v) => (typeof v === 'string' ? isSafeColor(v) : typeof v === 'number'))
  )
}

// 保存済みや、ほかのボードのデータを読む。1つ壊れているだけで全部を失わないよう、
// 壊れたものだけを除く。トークンのデータでなければ null
export const readTokensData = (raw: unknown): TokensData | null => {
  if (!isNode(raw) || raw.version !== TOKENS_DATA_VERSION) return null
  const { modes, collections, tokens } = raw
  if (!Array.isArray(modes) || !Array.isArray(collections) || !Array.isArray(tokens)) return null
  return {
    version: TOKENS_DATA_VERSION,
    modes: modes.filter(isNamed),
    // どのモードを持つかは、normalizeTokensData がそろえる
    collections: collections.filter(isNamed).map(({ id, name, isRemoved }) => ({
      id,
      name,
      modeIds: [],
      ...(isRemoved && { isRemoved }),
    })),
    tokens: tokens.filter(isToken),
  }
}

// すべてのモードに値を入れる。足りないモードには、はじめのモードの値を写す
const fillModeValues = (
  values: Record<ModeId, TokenValue>,
  modeIds: ModeId[]
): Record<ModeId, TokenValue> => {
  const hasValue = (id: ModeId) => Object.prototype.hasOwnProperty.call(values, id)
  const first = modeIds.find(hasValue)
  const seed = first === undefined ? Object.values(values)[0] : values[first]
  return Object.fromEntries(modeIds.map((id) => [id, hasValue(id) ? values[id] : seed]))
}

// 重なった名前に番号を付け、空の名前は fallback にする
const createNamer = (clean: (name: string) => string, fallback: string) => {
  const taken = new Set<string>()
  return (name: string): string => {
    const next = uniqueName(clean(name) || fallback, taken)
    taken.add(next)
    return next
  }
}

// 保存済みや、ほかのボードから読み込んだデータを、画面が前提にしている形にそろえる。
// ライトとダークがあり、すべてのトークンが全モードの値を持ち、名前が重ならない
// （以前の版では、モードの削除や、同じ名前のトークンが作れた）。消したものの名前は、もう使っていないものとする
export const normalizeTokensData = (data: TokensData): TokensData => {
  const base = createEmptyTokensData().modes
  const isBase = (id: ModeId) => base.some((mode) => mode.id === id)
  const modes = [
    ...base.map((mode) => data.modes.find(({ id }) => id === mode.id) ?? mode),
    ...data.modes.filter(({ id }) => !isBase(id)),
  ]
  const modeIds = modes.map(({ id }) => id)

  const nameCollection = createNamer(cleanCollectionName, TOKEN_LABELS.newCollectionName)
  const collections = data.collections.map((collection) => ({
    ...collection,
    name: collection.isRemoved ? collection.name : nameCollection(collection.name),
    modeIds,
  }))

  const namers = new Map(
    collections.map(({ id }) => [id, createNamer(cleanTokenName, TOKEN_LABELS.newTokenName)])
  )
  const tokens = data.tokens.map(
    (token): DesignToken => ({
      ...token,
      name: (!token.isRemoved && namers.get(token.collectionId)?.(token.name)) || token.name,
      values: fillModeValues(token.values, modeIds),
    })
  )
  return { ...data, modes, collections, tokens }
}
