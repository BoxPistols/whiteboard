import type { DesignToken, TokenCollection, TokenMode } from './tokenTypes'
import {
  DEFAULT_COLLECTION_NAME,
  MODE_DARK,
  MODE_LABELS,
  MODE_LIGHT,
  TOKEN_LABELS,
  TOKEN_USAGES,
  type TokenUsageSpec,
} from './tokenConstants'

const SEPARATOR = '/'

// 先頭の「$」は、DTCG が自分の項目に使う印のため外す
const cleanPart = (part: string): string => part.trim().replace(/^\$+/, '').trim()

// 前後の空白と、空の区切りを除く。同じ名前が、いつも同じ形になるようにする
export const cleanTokenName = (name: string): string =>
  name.split(SEPARATOR).map(cleanPart).filter(Boolean).join(SEPARATOR)

export const cleanCollectionName = cleanPart

// 使われている名前と重なったら、末尾に -2, -3… を付ける
export const uniqueName = (name: string, taken: ReadonlySet<string>): string => {
  if (!taken.has(name)) return name
  let n = 2
  while (taken.has(`${name}-${n}`)) n += 1
  return `${name}-${n}`
}

const findUsage = (id: string): TokenUsageSpec | undefined =>
  TOKEN_USAGES.find((usage) => usage.id === id.toLowerCase())

// 名前を、用途を表す先頭（radius/ など）と残りに分ける。用途が分からなければ、先頭は空にする
export const splitTokenName = (name: string): { prefix: string; rest: string } => {
  const index = name.indexOf(SEPARATOR) + 1
  const isKnown = index > 0 && !!findUsage(name.slice(0, index - 1))
  return isKnown
    ? { prefix: name.slice(0, index), rest: name.slice(index) }
    : { prefix: '', rest: name }
}

// トークンの用途。色は種類だけで分かる。大きさは名前の先頭で見分け、
// 読み込んだファイルのまとまりがコレクションになっているときは、その名前で見分ける
export const usageOf = (
  { name, type }: Pick<DesignToken, 'name' | 'type'>,
  collectionName = ''
): TokenUsageSpec | undefined => {
  const [color] = TOKEN_USAGES
  if (type === 'color') return color
  const usage = findUsage(name.split(SEPARATOR)[0]) ?? findUsage(collectionName)
  return usage?.type === 'color' ? undefined : usage
}

// はじめからあるモードか。読み込んだモードの ID は、どんな文字列のこともある
export const isBaseMode = (id: string): id is typeof MODE_LIGHT | typeof MODE_DARK =>
  id === MODE_LIGHT || id === MODE_DARK

export const getModeLabel = ({ id, name }: TokenMode): string =>
  isBaseMode(id) ? (MODE_LABELS[id] ?? name) : name

// はじめからあるコレクションは、名前を変えるまで日本語で出す
export const getCollectionLabel = ({ name }: TokenCollection): string =>
  name === DEFAULT_COLLECTION_NAME ? TOKEN_LABELS.defaultCollection : name
