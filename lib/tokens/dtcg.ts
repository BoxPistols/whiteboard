import type { DesignToken, ModeId, TokenMode, TokensData } from './tokenTypes'
import {
  DEFAULT_COLLECTION_NAME,
  TOKENS_DATA_VERSION,
  createEmptyTokensData,
} from './tokenConstants'
import {
  EXT_META,
  EXT_MODE_VALUES,
  readDTCG,
  readExtension,
  ROOT_KEY,
  type DTCGToken,
} from './dtcgReader'
import { isNode, type DTCGNode } from './dtcgValues'
import { isNamed, normalizeTokensData } from './normalizeTokens'
import { cleanCollectionName, cleanTokenName, getModeLabel } from './tokenNames'

// W3C DTCG（Design Tokens Community Group）形式の import/export。
// 標準の DTCG は単一値（$value + $type）でモード/コレクションの概念を持たないため、
// 当アプリ固有のメタ（モード一覧・コレクション・モード別値）は $extensions に格納してロスレス往復する。
// 構造:
//   {
//     "$extensions": { "com.whiteboard.tokens": { version, modes, collections } },
//     "<CollectionName>": { "<group>": { "<token>": { $type, $value, $extensions:{...modeValues} } } }
//   }

// Figma は、モード（ライト・ダーク）ごとに別のファイルへ書き出し、その名前をここに残す
const EXT_FIGMA_MODE = 'com.figma.modeName'

// 「__proto__」のような名前も、ただの名前として扱える入れ物
const createNode = (): DTCGNode => Object.create(null) as DTCGNode

// 名前の区切りごとに入れ子にして、値を置く
const placeLeaf = (group: DTCGNode, name: string, leaf: DTCGNode): void => {
  let node = group
  name.split('/').forEach((part) => {
    // 途中にトークンがあるときは（accent と accent/light）、グループに変えて自身の値を残す
    if ('$value' in node) {
      const own = { ...node }
      Object.keys(node).forEach((key) => delete node[key])
      node[ROOT_KEY] = own
    }
    node[part] ??= createNode()
    node = node[part] as DTCGNode
  })
  if (Object.keys(node).length > 0) node[ROOT_KEY] = leaf
  else Object.assign(node, leaf)
}

export function exportToDTCG(data: TokensData): DTCGNode {
  const root = createNode()
  root.$extensions = {
    [EXT_META]: {
      version: TOKENS_DATA_VERSION,
      modes: data.modes,
      collections: data.collections,
    },
  }
  const names = new Map(data.collections.map(({ id, name }) => [id, name]))
  const firstModeId = data.modes[0].id

  data.tokens.forEach(({ name, collectionId, type, values }) => {
    const collectionName = names.get(collectionId) ?? collectionId
    root[collectionName] ??= createNode()
    placeLeaf(root[collectionName] as DTCGNode, name, {
      $type: type,
      // DTCG が要求する $value は先頭モードの値（モード別は $extensions に保持）
      $value: values[firstModeId],
      $extensions: { [EXT_MODE_VALUES]: { ...values } },
    })
  })
  return root
}

export interface DTCGImportResult extends TokensData {
  importedCount: number
  // 使えない種類や、たどれない参照のために省いた数
  skippedCount: number
}

// このアプリが書き出したファイルなら、モードとコレクションの一覧を返す
const readMeta = (root: DTCGNode) => {
  const meta = readExtension(root, EXT_META)
  if (!isNode(meta)) return null
  const listOf = (items: unknown) => (Array.isArray(items) ? items.filter(isNamed) : [])
  return {
    modes: listOf(meta.modes).map(({ id, name }): TokenMode => ({ id, name })),
    collectionNames: listOf(meta.collections).map(({ name }) => name),
  }
}

// ファイルのモードの ID を、いまのモードの ID に読み替える。無いモードは増やす
const mergeModes = (current: TokenMode[], incoming: TokenMode[]) => {
  const modes = [...current]
  const ids = new Map<ModeId, ModeId>()
  incoming.forEach((mode) => {
    const same = modes.find((m) => m.id === mode.id) ?? modes.find((m) => m.name === mode.name)
    if (!same) modes.push(mode)
    ids.set(mode.id, (same ?? mode).id)
  })
  return { modes, ids }
}

const findModeByName = (modes: TokenMode[], name: unknown): TokenMode | undefined => {
  if (typeof name !== 'string') return undefined
  return modes.find((mode) =>
    [mode.name, getModeLabel(mode)].some((n) => n.toLowerCase() === name.toLowerCase())
  )
}

// ファイルのトークンを、いまのトークンに加える。同じコレクションの同じ名前は、
// 要素との結び付きが切れないよう、今の ID のまま値だけを更新する
export function importFromDTCG(
  dtcg: unknown,
  current: TokensData = { ...createEmptyTokensData(), collections: [] }
): DTCGImportResult {
  const root = isNode(dtcg) ? dtcg : createNode()
  const meta = readMeta(root)
  const { tokens: incoming, skippedCount } = readDTCG(root)
  const { modes, ids: modeIds } = mergeModes(current.modes, meta?.modes ?? [])
  const fileMode = findModeByName(modes, readExtension(root, EXT_FIGMA_MODE))
  const collections = [...current.collections]
  const tokens = [...current.tokens]

  const findCollection = (name: string) =>
    collections.find((c) => c.name === cleanCollectionName(name))
  const ensureCollection = (name: string): string => {
    const existing = findCollection(name)
    if (existing) return existing.id
    const collection = { id: crypto.randomUUID(), name: cleanCollectionName(name), modeIds: [] }
    collections.push(collection)
    return collection.id
  }
  meta?.collectionNames.forEach(ensureCollection)

  // いちばん外側のまとまりは、コレクションとして扱う。ただし、ほかのツールのファイルで、
  // まとまりに入っていないものと、いまある名前の続き（color/…）になるものは、名前に含める
  const locate = (path: string[]): { collectionId: string; name: string } => {
    const [group, ...rest] = path
    const sibling =
      meta || findCollection(group)
        ? undefined
        : current.tokens.find((t) => t.name.startsWith(`${cleanTokenName(group)}/`))
    if (!sibling && rest.length > 0) {
      return { collectionId: ensureCollection(group), name: cleanTokenName(rest.join('/')) }
    }
    const collectionId =
      sibling?.collectionId ?? collections[0]?.id ?? ensureCollection(DEFAULT_COLLECTION_NAME)
    return { collectionId, name: cleanTokenName(path.join('/')) }
  }

  const toValues = ({ value, modeValues }: DTCGToken): DesignToken['values'] => {
    const byMode = Object.entries(modeValues).map(([id, v]) => [modeIds.get(id) ?? id, v])
    if (byMode.length > 0) return Object.fromEntries(byMode)
    return Object.fromEntries((fileMode ? [fileMode] : modes).map(({ id }) => [id, value]))
  }

  incoming.forEach((item) => {
    const { type, path } = item
    const { collectionId, name } = locate(path)
    const values = toValues(item)
    const index = tokens.findIndex((t) => t.collectionId === collectionId && t.name === name)
    if (index < 0) {
      tokens.push({ id: crypto.randomUUID(), name, collectionId, type, values })
      return
    }
    const token = tokens[index]
    // 種類が変わるときは、ファイルに無いモードに、前の種類の値を残さない
    const kept = token.type === type ? token.values : {}
    tokens[index] = { ...token, type, values: { ...kept, ...values } }
  })

  return {
    ...normalizeTokensData({ ...current, modes, collections, tokens }),
    importedCount: incoming.length,
    skippedCount,
  }
}
