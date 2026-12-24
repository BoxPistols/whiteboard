import { isRecord } from '../editor/rawValue'
import { CLOUD_FORMAT, createBoardContent, readBoardFile } from './cloudBoard'
import { CloudError } from './cloudError'
import type { BoardContent, CloudComponent, CloudPage } from './cloudTypes'
import { toStableText } from './hash'
import type { DesignToken, TokenCollection, TokenMode } from '../tokens/tokenTypes'

// 同期フォルダに、端末ごとに置く一覧。
//
// OneDrive などの同期アプリは、届くのが遅れたり、順番が入れ替わったりする。1つの一覧を2台で書き換えると、
// 片方が別の名前で残る（競合コピー）ため、端末ごとに自分の一覧だけを書き、読むときに合わせる（joinBoards.ts）。
// どちらが新しいかは、項目ごとの「最後に変えた印」と、端末ごとの「どこまで見たか」で見分ける

// 変えた印。どの端末が、いつ変えたか。at は、同じ端末の中では必ず増える
export interface Stamp {
  by: string
  at: number
}

// 端末ごとの、もう取り込んだ最後の印の時刻
export type Seen = Record<string, number>

// 1つの項目の、分けて比べる部分ごとの印。同時に変えたものをまとめたときは、両方の印を持つ
export type RowStamps = Record<string, Stamp[]>

export interface DeviceBoard extends BoardContent {
  format: number
  // 書いた端末
  device: string
  // 書くたびに変わる
  rev: string
  seen: Seen
  stamps: Record<string, RowStamps>
}

// --- 比べる単位 ---

export type RowKind = 'page' | 'component' | 'mode' | 'collection' | 'token' | 'order'
type ListKind = Exclude<RowKind, 'order'>

const LIST_KINDS: ListKind[] = ['page', 'component', 'mode', 'collection', 'token']

// 項目を、別々に変えられる部分に分けたもの。body は、名前とメモのほかのすべて
export interface Row {
  kind: RowKind
  id: string
  values: Record<string, unknown>
}

export type Rows = ReadonlyMap<string, Row>

const keyOf = (kind: RowKind, id: string): string => `${kind}/${id}`

const listsOf = ({
  pages,
  components,
  tokens,
}: BoardContent): Record<ListKind, { id: string; name: string }[]> => ({
  page: pages,
  component: components,
  mode: tokens.modes,
  collection: tokens.collections,
  token: tokens.tokens,
})

export const toRows = (content: BoardContent): Rows => {
  const lists = listsOf(content)
  const rows = LIST_KINDS.flatMap((kind): Row[] => {
    const items = lists[kind]
    return [
      { kind: 'order', id: kind, values: { body: items.map(({ id }) => id) } },
      ...items.map(({ id, name, ...rest }): Row => {
        if (kind !== 'page') return { kind, id, values: { body: rest, name } }
        const { notes = '', ...body } = rest as Partial<CloudPage>
        return { kind, id, values: { body, name, notes } }
      }),
    ]
  })
  return new Map(rows.map((row) => [keyOf(row.kind, row.id), row]))
}

const toItem = ({ id, values: { body, name, notes } }: Row): object => ({
  id,
  name,
  ...(!!notes && { notes }),
  ...(body as object),
})

// 並びに載っていないものは、最後に続ける
const listRows = (rows: Rows, kind: ListKind): object[] => {
  const order = (rows.get(keyOf('order', kind))?.values.body ?? []) as string[]
  const ids = [...rows.values()].filter((row) => row.kind === kind).map(({ id }) => id)
  const rest = ids.filter((id) => !order.includes(id)).sort()
  return [...order, ...rest].flatMap((id) => {
    const row = rows.get(keyOf(kind, id))
    return row ? [toItem(row)] : []
  })
}

// toRows で分けたものを、元の形に戻す
export const fromRows = (rows: Rows): BoardContent => ({
  pages: listRows(rows, 'page') as CloudPage[],
  components: listRows(rows, 'component') as CloudComponent[],
  tokens: {
    version: 1,
    modes: listRows(rows, 'mode') as TokenMode[],
    collections: listRows(rows, 'collection') as TokenCollection[],
    tokens: listRows(rows, 'token') as DesignToken[],
  },
})

// --- 読み書き ---

const isStamp = (raw: unknown): raw is Stamp =>
  isRecord(raw) && typeof raw.by === 'string' && typeof raw.at === 'number'

const isRowStamps = (raw: unknown): raw is RowStamps =>
  isRecord(raw) && Object.values(raw).every((list) => Array.isArray(list) && list.every(isStamp))

const isSeen = (raw: unknown): raw is Seen =>
  isRecord(raw) && Object.values(raw).every((at) => typeof at === 'number')

const isStamps = (raw: unknown): raw is Record<string, RowStamps> =>
  isRecord(raw) && Object.values(raw).every(isRowStamps)

export const readDeviceBoard = (text: string): DeviceBoard => {
  const { raw, content } = readBoardFile(text)
  const { device, rev, seen, stamps } = raw
  if (typeof device !== 'string' || typeof rev !== 'string' || !isSeen(seen) || !isStamps(stamps)) {
    throw new CloudError('failed')
  }
  return { format: CLOUD_FORMAT, device, rev, seen, stamps, ...content }
}

export const createDeviceBoard = (device: string): DeviceBoard => ({
  format: CLOUD_FORMAT,
  device,
  rev: '',
  seen: {},
  stamps: {},
  ...createBoardContent(),
})

export const joinSeen = (a: Seen, b: Seen): Seen => {
  const devices = new Set([...Object.keys(a), ...Object.keys(b)])
  return Object.fromEntries([...devices].map((id) => [id, Math.max(a[id] ?? 0, b[id] ?? 0)]))
}

// board のうち、合わせるときに中身が要るページと部品。others が取り込んだり、描き進めたりした分は要らない
export const findNewEntries = (
  { pages, components, stamps }: DeviceBoard,
  others: DeviceBoard[]
): (CloudPage | CloudComponent)[] => {
  const seen = others.map((other) => other.seen).reduce(joinSeen, {})
  const isNew = (key: string) =>
    (stamps[key]?.body ?? []).some(({ by, at }) => (seen[by] ?? 0) < at)
  const isBehind = ({ id, rev }: CloudPage) =>
    others.some((other) => other.pages.some((page) => page.id === id && page.past.includes(rev)))
  return [
    ...pages.filter((page) => isNew(keyOf('page', page.id)) && !isBehind(page)),
    ...components.filter(({ id }) => isNew(keyOf('component', id))),
  ]
}

// known の変更を、すべて取り込んでいるか
export const isCovering = (seen: Seen, known: Seen): boolean =>
  Object.entries(known).every(([device, at]) => (seen[device] ?? 0) >= at)

// previous の内容を content に変えた、この端末の一覧。変えた部分だけに、新しい印を付ける
export const nextDeviceBoard = (previous: DeviceBoard, content: BoardContent): DeviceBoard => {
  const { device, seen, stamps } = previous
  // 端末の時計が戻っていても、これまでの印より後にする
  const stamp = { by: device, at: Math.max(Date.now(), ...Object.values(seen).map((at) => at + 1)) }
  const before = toRows(previous)
  let isStamped = false
  const next = [...toRows(content)].map(([key, { values }]): [string, RowStamps] => {
    const known = before.get(key)?.values
    const isSame = (part: string) =>
      !!known &&
      !!stamps[key]?.[part]?.length &&
      toStableText(known[part]) === toStableText(values[part])
    const parts = Object.keys(values)
    // 名前だけを変えたときも body に印を付け、ほかの端末がそれを知らずに消しても残るようにする
    const isTouched = parts.some((part) => !isSame(part))
    isStamped ||= isTouched
    return [
      key,
      Object.fromEntries(
        parts.map((part) => {
          const isKept = isSame(part) && !(part === 'body' && isTouched)
          return [part, isKept ? stamps[key][part] : [stamp]]
        })
      ),
    ]
  })
  return {
    ...previous,
    ...content,
    rev: crypto.randomUUID(),
    seen: isStamped ? { ...seen, [device]: stamp.at } : seen,
    stamps: Object.fromEntries(next),
  }
}
