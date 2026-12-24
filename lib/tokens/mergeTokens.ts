import type { DesignToken, TokenCollection, TokenMode, TokensData } from './tokenTypes'
import { normalizeTokensData } from './normalizeTokens'
import { MODE_DARK, MODE_LIGHT } from './tokenConstants'
import { withoutRemoved } from './visibleTokens'

// 読み込むトークンの ID から、同じ中身の、いまあるトークンの ID を引く表
export type TokenAliases = ReadonlyMap<string, string>

export interface TokenMerge {
  data: TokensData
  aliases: TokenAliases
  // 同じトークンで値の違うものがあり、いまのボードの値を残した
  hasKeptValues: boolean
}

// 要素の見た目を決めるのは、明暗の2つの値だけ
const isSameValue = (a: DesignToken, b: DesignToken): boolean =>
  a.type === b.type && [MODE_LIGHT, MODE_DARK].every((mode) => a.values[mode] === b.values[mode])

const isSameToken = (a: DesignToken, b: DesignToken): boolean =>
  a.name === b.name && isSameValue(a, b)

// 名前の付いたまとまりを合わせる。ID か名前が同じなら、いまあるものを使う
const mergeNamed = <T extends TokenMode | TokenCollection>(
  current: T[],
  visible: T[],
  incoming: T[]
): { items: T[]; ids: Map<string, string> } => {
  const ids = new Map(
    incoming.map((item) => {
      const same =
        current.find(({ id }) => id === item.id) ?? visible.find(({ name }) => name === item.name)
      return [item.id, (same ?? item).id]
    })
  )
  return {
    items: [
      ...current,
      ...incoming.filter(({ id }) => ids.get(id) === id && !current.some((c) => c.id === id)),
    ],
    ids,
  }
}

interface MergeOptions {
  // 同じ名前と値でも、コレクションが違えば別のトークンとして残す
  isPerCollection?: boolean
}

// ほかのボードや、前に書き出した控えのトークンを、いまのトークンに加える。
// 控えを読み込んだだけで、いまのページの見た目が変わらないよう、いまある値・名前・消した印は変えない
export const mergeTokensData = (
  current: TokensData,
  raw: TokensData,
  { isPerCollection = false }: MergeOptions = {}
): TokenMerge => {
  const incoming = normalizeTokensData(raw)
  const visible = withoutRemoved(current)
  const modes = mergeNamed(current.modes, visible.modes, incoming.modes)
  const collections = mergeNamed(current.collections, visible.collections, incoming.collections)

  const byId = new Map(current.tokens.map((token) => [token.id, token]))
  const aliases = new Map<string, string>()
  const added: DesignToken[] = []
  incoming.tokens.forEach((token) => {
    if (byId.has(token.id)) return
    const collectionId = collections.ids.get(token.collectionId) ?? token.collectionId
    const same = token.isRemoved
      ? undefined
      : visible.tokens.find(
          (other) =>
            isSameToken(other, token) && (!isPerCollection || other.collectionId === collectionId)
        )
    if (same) {
      aliases.set(token.id, same.id)
      return
    }
    added.push({
      ...token,
      collectionId,
      values: Object.fromEntries(
        Object.entries(token.values).map(([id, value]) => [modes.ids.get(id) ?? id, value])
      ),
    })
  })

  // 中身がすべて、いまあるもので足りたコレクションは、空のまま増やさない。
  // 消してあったコレクションは、新しいトークンが入るときだけ一覧に戻す
  const filled = new Set(added.filter((t) => !t.isRemoved).map((t) => t.collectionId))
  const isKnown = new Set(current.collections.map(({ id }) => id))
  const isWithTokens = new Set(added.map((t) => t.collectionId))
  const data = normalizeTokensData({
    ...current,
    modes: modes.items,
    collections: collections.items
      .filter(({ id }) => isKnown.has(id) || isWithTokens.has(id))
      .map(({ isRemoved, ...item }) => ({
        ...item,
        ...(isRemoved && !filled.has(item.id) && { isRemoved }),
      })),
    tokens: [...current.tokens, ...added],
  })
  const hasKeptValues = incoming.tokens.some((token) => {
    const mine = byId.get(token.id)
    return !!mine && !mine.isRemoved && !token.isRemoved && !isSameValue(mine, token)
  })
  return { data, aliases, hasKeptValues }
}

interface TokenUser {
  data?: { tokenRefs?: Record<string, string | undefined> } | null
  objects?: unknown
}

const isUser = (value: unknown): value is TokenUser => !!value && typeof value === 'object'

// 保存した形の要素と、その中の要素が使うトークンを、いまあるトークンに読み替える
export const replaceTokenRefs = <T>(node: T, aliases: TokenAliases): T => {
  if (aliases.size === 0 || !isUser(node)) return node
  const { data, objects } = node as TokenUser
  const refs = data?.tokenRefs
  return {
    ...node,
    ...(refs && {
      data: {
        ...data,
        tokenRefs: Object.fromEntries(
          Object.entries(refs).map(([key, id]) => [key, id && (aliases.get(id) ?? id)])
        ),
      },
    }),
    ...(Array.isArray(objects) && { objects: objects.map((o) => replaceTokenRefs(o, aliases)) }),
  }
}
