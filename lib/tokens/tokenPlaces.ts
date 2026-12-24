import { getCollectionLabel } from './tokenNames'
import type { TokensData } from './tokenTypes'
import { withoutRemoved } from './visibleTokens'

const cache = new WeakMap<TokensData, ReadonlyMap<string, string>>()

// 同じ名前が2つ以上並ぶトークンにだけ、見分けられるように添える、コレクションの名前（ID から引く）
export const readTokenPlaces = (data: TokensData): ReadonlyMap<string, string> => {
  const visible = withoutRemoved(data)
  const cached = cache.get(visible)
  if (cached) return cached
  const counts = new Map<string, number>()
  visible.tokens.forEach(({ name }) => counts.set(name, (counts.get(name) ?? 0) + 1))
  const labels = new Map(visible.collections.map((c) => [c.id, getCollectionLabel(c)]))
  const places = new Map(
    visible.tokens
      .filter(({ name }) => (counts.get(name) ?? 0) > 1)
      .map(({ id, collectionId }) => [id, labels.get(collectionId) ?? ''])
  )
  cache.set(visible, places)
  return places
}
