import { uniquePageName } from '../editor/pageList'
import { normalizeTokensData } from '../tokens/normalizeTokens'
import type { Removable } from '../tokens/tokenTypes'
import type { CloudComponent, CloudPage } from './cloudTypes'
import {
  createDeviceBoard,
  fromRows,
  joinSeen,
  toRows,
  type DeviceBoard,
  type Row,
  type Rows,
  type RowStamps,
  type Seen,
  type Stamp,
} from './deviceBoard'
import { toStableText } from './hash'
import { joinPast, mergeNotes } from './mergeBoard'
import { weave } from './mergeLists'

// すべての端末の一覧を合わせる。どれかの端末が取り込んだうえで置き換えた変更は、もう見ない。
// 互いに知らずに変えたものは、ここで決める。どの端末で合わせても、同じ結果になるようにする

interface Cell {
  value: unknown
  stamps: Stamp[]
}

type PageBody = Omit<CloudPage, 'id' | 'name' | 'notes'>
type ComponentBody = Omit<CloudComponent, 'id' | 'name'>

const hasSeen = (seen: Seen, { by, at }: Stamp): boolean => (seen[by] ?? 0) >= at

const includes = (stamps: Stamp[], { by, at }: Stamp): boolean =>
  stamps.some((stamp) => stamp.by === by && stamp.at === at)

const compareTexts = (a: string, b: string): number => (a === b ? 0 : a < b ? -1 : 1)

const compareStamps = (a: Stamp, b: Stamp): number => a.at - b.at || compareTexts(a.by, b.by)

const sortStamps = (stamps: Stamp[]): Stamp[] =>
  stamps
    .filter((stamp, i) => !includes(stamps.slice(0, i), stamp))
    .sort((a, b) => compareStamps(b, a))

// 後から変えたものを先にする
const sortCells = (cells: Cell[]): Cell[] =>
  [...cells].sort(
    (a, b) =>
      compareStamps(sortStamps(b.stamps)[0], sortStamps(a.stamps)[0]) ||
      compareTexts(toStableText(b.value), toStableText(a.value))
  )

// --- 互いに知らずに変えたもの ---

// 両方で中身を変えたページの、残らなかった方の置き場所。どの端末で決めても同じになる
export const copyIdOf = (rev: string): string => `page-${rev}`

interface Conflict {
  id: string
  loser: PageBody
}

type Resolve = (newer: unknown, older: unknown) => unknown

// 片方がもう片方の続きなら、新しい方。別々に描いていれば、後から変えた方を残し、もう片方を別のページにする
const createResolvePage =
  (id: string, conflicts: Conflict[]): Resolve =>
  (a, b) => {
    const [newer, older] = [a as PageBody, b as PageBody]
    if (newer.rev === older.rev || newer.past.includes(older.rev)) return newer
    if (older.past.includes(newer.rev)) return older
    const [winner, loser] = newer.isEmpty && !older.isEmpty ? [older, newer] : [newer, older]
    if (!loser.isEmpty) conflicts.push({ id, loser })
    // 残らなかった方のままの端末でも、別に変えたものと取り違えないよう、前の版として覚える
    return { ...winner, past: joinPast([loser.rev, ...winner.past], loser.past) }
  }

const resolveComponent: Resolve = (a, b) =>
  (b as ComponentBody).version > (a as ComponentBody).version ? b : a

// 片方が消したものは、変えた方を残す
const resolveToken: Resolve = (a, b) =>
  (a as Removable).isRemoved && !(b as Removable).isRemoved ? b : a

const createResolve = ({ kind, id }: Row, part: string, conflicts: Conflict[]): Resolve => {
  if (kind === 'order') return (newer, older) => weave(newer as string[], older as string[])
  if (part === 'notes') return (newer, older) => mergeNotes(older as string, '', newer as string)
  if (part !== 'body') return (newer) => newer
  if (kind === 'page') return createResolvePage(id, conflicts)
  return kind === 'component' ? resolveComponent : resolveToken
}

// --- 1つの項目 ---

interface Source {
  rows: Rows
  stamps: Record<string, RowStamps>
  seen: Seen
}

const cellOf = ({ rows, stamps }: Source, key: string, part: string): Cell | null => {
  const row = rows.get(key)
  return row ? { value: row.values[part], stamps: stamps[key]?.[part] ?? [] } : null
}

// どの端末にも置き換えられていない変更だけを残す。消した端末は、取り込んだ変更をすべて置き換えている
const findLiveCells = (sources: Source[], key: string, part: string): Cell[] => {
  const cells = sources.map((source) => cellOf(source, key, part))
  const isLive = (stamp: Stamp) =>
    sources.every(({ seen }, i) => !hasSeen(seen, stamp) || includes(cells[i]?.stamps ?? [], stamp))
  return cells.flatMap((cell) => {
    const stamps = cell?.stamps.filter(isLive) ?? []
    return cell && stamps.length > 0 ? { value: cell.value, stamps } : []
  })
}

// ページを消した端末を通して印だけを見ると、互いに相手を置き換えたことになる場合がある。
// どれも残らないときは、最後に変えたものを使う
const findNewestCell = (sources: Source[], key: string, part: string): Cell[] => {
  const cells = sources.flatMap((source) => cellOf(source, key, part) ?? [])
  const stamped = cells.filter(({ stamps }) => stamps.length > 0)
  return (stamped.length > 0 ? sortCells(stamped) : cells).slice(0, 1)
}

// もう片方の変更をすべて含むものがあれば、そちらだけにする
const dropCovered = (cells: Cell[]): Cell[] => {
  const isCovering = (a: Cell, b: Cell) => b.stamps.every((stamp) => includes(a.stamps, stamp))
  return cells.filter(
    (cell, i) =>
      !cells.some((other, j) => {
        if (i === j || !isCovering(other, cell)) return false
        // 同じ変更をまとめたものどうしなら、並びの先の方
        return !isCovering(cell, other) || j < i
      })
  )
}

// ほかの候補の前の版でしかないページは、先に外す。1つずつ比べる途中で、別のページとして残さないため
const dropPast = (cells: Cell[]): Cell[] => {
  const isPastOf = (a: PageBody, b: PageBody) =>
    a.rev !== b.rev && b.past.includes(a.rev) && !a.past.includes(b.rev)
  const latest = cells.filter(
    ({ value }) => !cells.some((other) => isPastOf(value as PageBody, other.value as PageBody))
  )
  return latest.length > 0 ? latest : cells
}

const joinCells = (cells: Cell[], resolve: Resolve, pick = dropCovered): Cell => {
  const [first, ...rest] = pick(sortCells(cells))
  return {
    value: rest.reduce(
      (value, other) =>
        toStableText(value) === toStableText(other.value) ? value : resolve(value, other.value),
      first.value
    ),
    stamps: sortStamps(cells.flatMap(({ stamps }) => stamps)),
  }
}

const pickPageBodies = (cells: Cell[]): Cell[] => dropPast(dropCovered(cells))

interface Joined {
  row: Row
  stamps: RowStamps
}

const joinRow = (sources: Source[], key: string, conflicts: Conflict[]): Joined | null => {
  const bodies = findLiveCells(sources, key, 'body')
  if (bodies.length === 0) return null
  const holders = sources.filter(({ rows }) => rows.has(key))
  const row = holders[0].rows.get(key)!
  const cells = Object.keys(row.values).map((part): [string, Cell] => {
    // 名前とメモは、ページごと消した端末があっても、残した端末のものを使う
    const live = part === 'body' ? bodies : findLiveCells(holders, key, part)
    const found = live.length > 0 ? live : findNewestCell(holders, key, part)
    const resolve = createResolve(row, part, conflicts)
    const isPageBody = row.kind === 'page' && part === 'body'
    return [part, joinCells(found, resolve, isPageBody ? pickPageBodies : dropCovered)]
  })
  return {
    row: { ...row, values: Object.fromEntries(cells.map(([part, { value }]) => [part, value])) },
    stamps: Object.fromEntries(cells.map(([part, { stamps }]) => [part, stamps])),
  }
}

// --- ページの名前と写し ---

const pageKeyOf = (id: string): string => `page/${id}`

const pagesIn = (joined: Map<string, Joined>): { id: string; name: string }[] =>
  [...joined.values()]
    .flatMap(({ row: { kind, id, values } }) =>
      kind === 'page' ? { id, name: values.name as string } : []
    )
    .sort((a, b) => compareTexts(a.id, b.id))

// 互いに知らずに付けた同じ名前は、番号を付けて見分けられるようにする。1つの端末で付けたものは、そのままにする
const renameTwins = (joined: Map<string, Joined>, sources: Source[]): void => {
  const pages = pagesIn(joined)
  pages.forEach((page, i) => {
    const isKnown = (other: { id: string }) =>
      sources.some(({ rows }) =>
        [page, other].every(({ id }) => rows.get(pageKeyOf(id))?.values.name === page.name)
      )
    const twins = pages.slice(0, i).filter(({ name }) => name === page.name)
    if (twins.every(isKnown)) return
    const { row, stamps } = joined.get(pageKeyOf(page.id))!
    page.name = uniquePageName(pages, page.name)
    joined.set(pageKeyOf(page.id), {
      row: { ...row, values: { ...row.values, name: page.name } },
      stamps: { ...stamps, name: [] },
    })
  })
}

// 写しの印は、書くときに付ける
const addCopies = (joined: Map<string, Joined>, conflicts: Conflict[]): void => {
  const sorted = [...conflicts].sort((a, b) => compareTexts(a.loser.rev, b.loser.rev))
  for (const { id, loser } of sorted) {
    const copyId = copyIdOf(loser.rev)
    if (joined.has(pageKeyOf(copyId))) continue
    const pages = pagesIn(joined)
    const name = uniquePageName(pages, pages.find((page) => page.id === id)?.name ?? '')
    joined.set(pageKeyOf(copyId), {
      row: { kind: 'page', id: copyId, values: { body: loser, name, notes: '' } },
      stamps: {},
    })
    const order = joined.get('order/page')
    if (!order) continue
    const ids = [...(order.row.values.body as string[])]
    ids.splice(ids.indexOf(id) + 1, 0, copyId)
    joined.set('order/page', { ...order, row: { ...order.row, values: { body: ids } } })
  }
}

// device の端末から見た、合わせた一覧
export const joinBoards = (device: string, boards: DeviceBoard[]): DeviceBoard => {
  if (boards.length === 0) return createDeviceBoard(device)
  const sources = boards.map(
    (board): Source => ({ rows: toRows(board), stamps: board.stamps, seen: board.seen })
  )
  const conflicts: Conflict[] = []
  const joined = new Map<string, Joined>()
  for (const key of new Set(sources.flatMap(({ rows }) => [...rows.keys()]))) {
    const row = joinRow(sources, key, conflicts)
    if (row) joined.set(key, row)
  }
  renameTwins(joined, sources)
  addCopies(joined, conflicts)
  const content = fromRows(new Map([...joined].map(([key, { row }]) => [key, row])))
  return {
    ...boards[0],
    ...content,
    device,
    tokens: normalizeTokensData(content.tokens),
    seen: boards.map(({ seen }) => seen).reduce(joinSeen),
    stamps: Object.fromEntries([...joined].map(([key, { stamps }]) => [key, stamps])),
  }
}
