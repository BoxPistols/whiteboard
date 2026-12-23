import type { ModeId, TokenType, TokenValue } from './tokenTypes'
import { inferType, isNode, readValue, type DTCGNode } from './dtcgValues'

// このアプリが書き出すファイルにだけ付ける、独自の情報
export const EXT_META = 'com.whiteboard.tokens'
export const EXT_MODE_VALUES = 'com.whiteboard.modeValues'
// グループ自身の値（accent と accent/light が両方あるときの accent）を入れる、決まった名前
export const ROOT_KEY = '$root'

// 使える種類。DTCG に無いものは、Tokens Studio が書き出す名前
const TYPES: ReadonlyMap<string, TokenType> = new Map([
  ['color', 'color'],
  ['dimension', 'dimension'],
  ['number', 'number'],
  ['spacing', 'dimension'],
  ['sizing', 'dimension'],
  ['borderRadius', 'dimension'],
  ['borderWidth', 'dimension'],
  ['fontSizes', 'dimension'],
])

// {color.primary} のように、別のトークンを指す値
const ALIAS = /^\{([^{}]+)\}$/
const ROOT_SUFFIX = `.${ROOT_KEY}`

export interface DTCGToken {
  path: string[]
  type: TokenType
  value: TokenValue
  // モードごとの値。このアプリが書き出したファイルにだけある
  modeValues: Record<ModeId, TokenValue>
}

interface Leaf {
  path: string[]
  type: string | undefined
  value: unknown
  modeValues: unknown
}

export const readExtension = (node: DTCGNode, key: string): unknown =>
  isNode(node.$extensions) ? node.$extensions[key] : undefined

// すべてのトークンを、親のグループから引き継いだ種類と一緒に集める
const collectLeaves = (node: DTCGNode, path: string[], inherited?: string): Leaf[] => {
  const type = typeof node.$type === 'string' ? node.$type : inherited
  const own: Leaf[] =
    '$value' in node && path.length > 0
      ? [{ path, type, value: node.$value, modeValues: readExtension(node, EXT_MODE_VALUES) }]
      : []
  const nested = Object.entries(node).flatMap(([key, child]) => {
    if (!isNode(child)) return []
    if (key === ROOT_KEY) return collectLeaves(child, path, type)
    return key.startsWith('$') ? [] : collectLeaves(child, [...path, key], type)
  })
  return [...own, ...nested]
}

// 別のトークンを指す値を、たどった先の値に置き換える。見つからないものと、
// ぐるぐる回って終わらないものは null
const createResolver = (leaves: Leaf[]) => {
  const byPath = new Map(leaves.map((leaf) => [leaf.path.join('.'), leaf]))
  const groups = new Set(leaves.map((leaf) => leaf.path[0]))

  // Tokens Studio は、いちばん外側のまとまりの名前を省いて指す。自分のいるまとまりから探す
  const find = (name: string, from: Leaf): Leaf | undefined =>
    byPath.get(name) ??
    [from.path[0], ...groups]
      .map((group) => byPath.get(`${group}.${name}`))
      .find((leaf) => leaf !== undefined)

  const resolve = (leaf: Leaf, seen: readonly Leaf[] = []): Leaf | null => {
    const [, alias] = (typeof leaf.value === 'string' && ALIAS.exec(leaf.value.trim())) || []
    if (!alias) return leaf
    const target = find(
      alias.endsWith(ROOT_SUFFIX) ? alias.slice(0, -ROOT_SUFFIX.length) : alias,
      leaf
    )
    if (!target || seen.includes(target)) return null
    const resolved = resolve(target, [...seen, leaf])
    return resolved && { ...leaf, type: leaf.type ?? resolved.type, value: resolved.value }
  }
  return resolve
}

const readModeValues = (type: TokenType, values: unknown): Record<ModeId, TokenValue> =>
  Object.fromEntries(
    Object.entries(isNode(values) ? values : {}).flatMap(([mode, raw]) => {
      const value = readValue(type, raw)
      return value === null ? [] : [[mode, value]]
    })
  )

const toToken = (leaf: Leaf | null): DTCGToken | null => {
  if (!leaf) return null
  const type = leaf.type === undefined ? inferType(leaf.value) : TYPES.get(leaf.type)
  const value = type && readValue(type, leaf.value)
  if (!type || value === undefined || value === null) return null
  return { path: leaf.path, type, value, modeValues: readModeValues(type, leaf.modeValues) }
}

// ファイルの中のトークンを、使える値にそろえて取り出す。
// 使えない種類（影・書体の組など）と、たどれない参照は読み飛ばす
export const readDTCG = (root: DTCGNode): { tokens: DTCGToken[]; skippedCount: number } => {
  const leaves = collectLeaves(root, [])
  const resolve = createResolver(leaves)
  const tokens = leaves.map((leaf) => toToken(resolve(leaf))).filter((token) => token !== null)
  return { tokens, skippedCount: leaves.length - tokens.length }
}
