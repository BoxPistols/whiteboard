import { mergeTokensData, type TokenAliases } from '../tokens/mergeTokens'
import { normalizeTokensData } from '../tokens/normalizeTokens'
import type { Removable, TokensData } from '../tokens/tokenTypes'
import { withoutRemoved } from '../tokens/visibleTokens'
import { toStableText } from './hash'

type Named = Removable & { id: string; name: string }

const isSame = (a: unknown, b: unknown): boolean => toStableText(a) === toStableText(b)

const pickItem = <T extends Named>(
  mine: T | undefined,
  base: T | undefined,
  theirs: T | undefined
): T | undefined => {
  if (isSame(mine, base)) return theirs
  if (isSame(theirs, base)) return mine
  // 両方で変わっていれば、先に送られているクラウドの方。ただし、片方が消したものは、変えた方を残す
  return !theirs || theirs.isRemoved ? (mine ?? theirs) : theirs
}

// クラウドの並びに、クラウドには無いものを続ける
const mergeItems = <T extends Named>(mine: T[], base: T[], theirs: T[]): T[] => {
  const ids = new Set([...theirs, ...base, ...mine].map(({ id }) => id))
  const find = (items: T[], id: string) => items.find((item) => item.id === id)
  return [...ids].flatMap((id) => pickItem(find(mine, id), find(base, id), find(theirs, id)) ?? [])
}

export interface CloudTokenMerge {
  tokens: TokensData
  // 手元で作ったトークンの ID から、同じ中身の、クラウドにあるトークンの ID を引く表
  aliases: TokenAliases
}

export const mergeCloudTokens = (
  local: TokensData,
  base: TokensData,
  theirs: TokensData
): CloudTokenMerge => {
  const isKnown = ({ id }: Named, items: Named[]) => items.some((item) => item.id === id)
  // 両方の端末で同じ名前のコレクションを作ったときは、クラウドの方にまとめる
  const others = withoutRemoved(theirs).collections
  const twins = new Map(
    local.collections
      .filter((c) => !isKnown(c, base.collections) && !isKnown(c, theirs.collections))
      .flatMap(({ id, name }) => {
        const twin = others.find((other) => other.name === name)
        return twin ? [[id, twin.id]] : []
      })
  )
  const mine = {
    ...local,
    collections: local.collections.filter(({ id }) => !twins.has(id)),
    tokens: local.tokens.map((token) => ({
      ...token,
      collectionId: twins.get(token.collectionId) ?? token.collectionId,
    })),
  }
  const isShared = (token: Named) => isKnown(token, base.tokens) || isKnown(token, theirs.tokens)
  // 両方の端末で同じ中身のトークンを作ったときも、1つにまとめる
  const { data, aliases } = mergeTokensData(
    normalizeTokensData({
      ...theirs,
      modes: mergeItems(mine.modes, base.modes, theirs.modes),
      collections: mergeItems(mine.collections, base.collections, theirs.collections),
      tokens: mergeItems(mine.tokens.filter(isShared), base.tokens, theirs.tokens),
    }),
    { ...mine, tokens: mine.tokens.filter((token) => !isShared(token)) },
    { isPerCollection: true }
  )
  return { tokens: data, aliases }
}
