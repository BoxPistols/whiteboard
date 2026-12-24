import type { Removable, TokensData } from './tokenTypes'

const cache = new WeakMap<TokensData, TokensData>()

const isKept = ({ isRemoved }: Removable): boolean => !isRemoved

// 消したものを除いたトークン。一覧に並べる・選ぶ・名前を比べる・書き出すときは、必ずここを通す。
// 消したトークンのデータは、使っている要素や部品、ほかのページの見た目を変えないために残してある。
// 同じデータには同じものを返す（ストアから読む部品が、描き直しを繰り返さないようにする）
export const withoutRemoved = (data: TokensData): TokensData => {
  const cached = cache.get(data)
  if (cached) return cached
  const visible = {
    ...data,
    modes: data.modes.filter(isKept),
    collections: data.collections.filter(isKept),
    tokens: data.tokens.filter(isKept),
  }
  cache.set(data, visible)
  return visible
}
