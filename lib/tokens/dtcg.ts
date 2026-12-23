import type {
  DesignToken,
  ModeId,
  TokenMode,
  TokensData,
  TokenType,
  TokenValue,
} from './tokenTypes'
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
import { recognizeMode, withoutModeWords } from './modeNames'
import { isNamed, normalizeTokensData } from './normalizeTokens'
import { cleanCollectionName, cleanTokenName, getModeLabel } from './tokenNames'
import { toNumber } from './tokenValues'
import { withoutRemoved } from './visibleTokens'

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

// 大きさは、DTCG の決まりどおり、単位と組にして書く
const toDTCGValue = (type: TokenType, value: TokenValue): unknown =>
  type === 'dimension' ? { value: toNumber(value), unit: 'px' } : value

export function exportToDTCG(tokensData: TokensData): DTCGNode {
  const data = withoutRemoved(tokensData)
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
      $value: toDTCGValue(type, values[firstModeId]),
      $extensions: {
        [EXT_MODE_VALUES]: Object.fromEntries(data.modes.map(({ id }) => [id, values[id]])),
      },
    })
  })
  return root
}

export interface DTCGImportResult extends TokensData {
  importedCount: number
  // 使えない種類や、たどれない参照のために省いた数
  skippedCount: number
  // 明暗のどちらの値か分からないのに、いまある値を変えてしまうトークンの数。
  // 0 でなければ、どちらに入れるかを確かめて、target を指定して読み直す
  unclearCount: number
}

// 明暗のどちらか分からない値を入れる先
export type ImportTarget = ModeId | 'both'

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
    const index = modes.findIndex((m) => m.id === mode.id)
    const same = modes[index] ?? modes.find((m) => !m.isRemoved && m.name === mode.name)
    if (!same) modes.push(mode)
    // 消してあったモードも、ファイルにあれば一覧に戻す
    else if (same.isRemoved) modes[index] = { id: same.id, name: same.name }
    ids.set(mode.id, (same ?? mode).id)
  })
  return { modes, ids }
}

const findModeByName = (modes: TokenMode[], name: unknown): TokenMode | undefined => {
  if (typeof name !== 'string') return undefined
  const isSame = (mode: TokenMode) =>
    [mode.name, getModeLabel(mode)].some((n) => n.toLowerCase() === name.toLowerCase())
  const visible = modes.filter((mode) => !mode.isRemoved)
  return visible.find(isSame) ?? visible.find(({ id }) => id === recognizeMode(name))
}

// いちばん外側のまとまりが、明暗ごとの値を分けて持つとき（light と dark など）の、名前とモードの組
const readModeGroups = (tokens: DTCGToken[]): ReadonlyMap<string, ModeId> => {
  const groups = new Map<string, ModeId>()
  tokens.forEach(({ path: [group, ...rest] }) => {
    const mode = rest.length > 0 ? recognizeMode(group) : null
    if (mode) groups.set(group, mode)
  })
  return new Set(groups.values()).size > 1 ? groups : new Map()
}

// ファイルのトークンを、いまのトークンに加える。同じコレクションの同じ名前は、
// 要素との結び付きが切れないよう、今の ID のまま値だけを更新する
export function importFromDTCG(
  dtcg: unknown,
  current: TokensData = { ...createEmptyTokensData(), collections: [] },
  target?: ImportTarget
): DTCGImportResult {
  const root = isNode(dtcg) ? dtcg : createNode()
  const meta = readMeta(root)
  const { tokens: incoming, skippedCount } = readDTCG(root)
  const { modes, ids: modeIds } = mergeModes(current.modes, meta?.modes ?? [])
  const fileMode = findModeByName(modes, readExtension(root, EXT_FIGMA_MODE))
  const collections = [...current.collections]
  const tokens = [...current.tokens]
  const modeGroups = meta ? new Map<string, ModeId>() : readModeGroups(incoming)
  const importedIds = new Set<string>()
  const unclearIds = new Set<string>()

  const findCollection = (name: string) =>
    collections.find((c) => !c.isRemoved && c.name === cleanCollectionName(name))
  const ensureCollection = (name: string): string => {
    const existing = findCollection(name)
    if (existing) return existing.id
    const collection = { id: crypto.randomUUID(), name: cleanCollectionName(name), modeIds: [] }
    collections.push(collection)
    return collection.id
  }
  meta?.collectionNames.forEach(ensureCollection)

  const getFirstCollection = () => collections.find((c) => !c.isRemoved)?.id
  const findSibling = (group: string) =>
    withoutRemoved(current).tokens.find((t) => t.name.startsWith(`${cleanTokenName(group)}/`))

  // 明暗で分かれたまとまりの中は、同じ名前が1つのトークンになるよう、同じコレクションに入れる
  const locateInMode = ([group, ...rest]: string[]) => {
    const place = withoutModeWords(group)
    const collectionId = place
      ? ensureCollection(place)
      : (findSibling(rest[0])?.collectionId ??
        getFirstCollection() ??
        ensureCollection(DEFAULT_COLLECTION_NAME))
    return { collectionId, name: cleanTokenName(rest.join('/')) }
  }

  // いちばん外側のまとまりは、コレクションとして扱う。ただし、ほかのツールのファイルで、
  // まとまりに入っていないものと、いまある名前の続き（color/…）になるものは、名前に含める
  const locate = (path: string[]): { collectionId: string; name: string } => {
    if (modeGroups.has(path[0])) return locateInMode(path)
    const [group, ...rest] = path
    const sibling = meta || findCollection(group) ? undefined : findSibling(group)
    if (!sibling && rest.length > 0) {
      return { collectionId: ensureCollection(group), name: cleanTokenName(rest.join('/')) }
    }
    const collectionId =
      sibling?.collectionId ?? getFirstCollection() ?? ensureCollection(DEFAULT_COLLECTION_NAME)
    return { collectionId, name: cleanTokenName(path.join('/')) }
  }

  // 明暗のどちらの値かが、ファイルから分かるか
  const isClear = !!meta || !!fileMode || modeGroups.size > 0
  const chosenMode = fileMode?.id ?? (target === 'both' ? undefined : target)
  const toValues = ({ path, value, modeValues }: DTCGToken): DesignToken['values'] => {
    const byMode = Object.entries(modeValues).map(([id, v]) => [modeIds.get(id) ?? id, v])
    if (byMode.length > 0) return Object.fromEntries(byMode)
    const mode = modeGroups.get(path[0]) ?? chosenMode
    return Object.fromEntries((mode ? [mode] : modes.map(({ id }) => id)).map((id) => [id, value]))
  }

  incoming.forEach((item) => {
    const { type, path } = item
    const { collectionId, name } = locate(path)
    const values = toValues(item)
    const index = tokens.findIndex(
      (t) => !t.isRemoved && t.collectionId === collectionId && t.name === name
    )
    if (index < 0) {
      const id = crypto.randomUUID()
      tokens.push({ id, name, collectionId, type, values })
      importedIds.add(id)
      return
    }
    const token = tokens[index]
    importedIds.add(token.id)
    const isChanged =
      token.type !== type || Object.entries(values).some(([id, v]) => token.values[id] !== v)
    if (isChanged && !isClear && !target) unclearIds.add(token.id)
    // 種類が変わるときは、ファイルに無いモードに、前の種類の値を残さない
    const kept = token.type === type ? token.values : {}
    tokens[index] = { ...token, type, values: { ...kept, ...values } }
  })

  return {
    ...normalizeTokensData({ ...current, modes, collections, tokens }),
    importedCount: importedIds.size,
    skippedCount,
    unclearCount: unclearIds.size,
  }
}
