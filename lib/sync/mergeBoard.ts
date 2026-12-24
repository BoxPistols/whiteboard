import type { ComponentDefinition } from '../components/componentTypes'
import { mapContents, nextVersion } from '../components/library'
import {
  createPageId,
  isBlankPage,
  isEmptyPage,
  isUntouchedPage,
  uniquePageName,
} from '../editor/pageList'
import { createPageRev, type Page } from '../storeHelpers'
import { replaceTokenRefs, type TokenAliases } from '../tokens/mergeTokens'
import type { TokensData } from '../tokens/tokenTypes'
import type { BoardContent, CloudComponent, CloudPage } from './cloudTypes'
import { createBoardContent } from './cloudBoard'
import { toStableText } from './hash'
import { mergeCloudTokens } from './mergeCloudTokens'
import { mergeLists, pickValue } from './mergeLists'

// 手元の内容
export interface LocalBoard {
  pages: Page[]
  components: ComponentDefinition[]
  tokens: TokensData
}

// 中身を、手元のもの（local）と、クラウドのファイル（remote）のどちらから取るか
export type MergedPage = Pick<Page, 'id' | 'name' | 'notes'> &
  ({ local: Page; remote?: undefined } | { remote: CloudPage; local?: undefined })

export type MergedComponent = Pick<ComponentDefinition, 'id' | 'name'> &
  (
    | { local: ComponentDefinition; remote?: undefined }
    | { remote: CloudComponent; local?: undefined }
  )

export interface MergedBoard {
  pages: MergedPage[]
  components: MergedComponent[]
  tokens: TokensData
  // 両方の端末で変えたページは、クラウドの方を元の ID に置き、手元の方を別のページにする。
  // 元の ID から、手元の方の新しい ID を引く
  copies: ReadonlyMap<string, string>
}

export interface MergeSource {
  local: LocalBoard
  // 前にそろえたときの一覧。初めてなら null
  base: BoardContent | null
  remote: BoardContent
  // 手元で消したページと部品
  removedIds: ReadonlySet<string>
}

// 部品の中身の版。バリアントの名前だけを変えたときは、番号（version）が変わらない
export const componentRev = ({ version, variants = [] }: ComponentDefinition): string =>
  toStableText([version, ...variants.map(({ id, name }) => [id, name])])

const paragraphsOf = (text: string): string[] => text.split(/\n{2,}/).filter(Boolean)

// どちらも利用者の書いた文なので、両方で変えていたら、クラウドの文に、手元で足した段落を続ける
export const mergeNotes = (mine = '', base = '', theirs = ''): string => {
  if (mine === theirs || theirs === base) return mine
  if (mine === base) return theirs
  // 取り込んだ後、送る前にやり直すことがあるため、クラウドにもある段落は重ねない
  const known = new Set([...paragraphsOf(base), ...paragraphsOf(theirs)])
  const added = paragraphsOf(mine).filter((paragraph) => !known.has(paragraph))
  return [theirs, ...added].filter(Boolean).join('\n\n')
}

// 1ページごとに、一覧に残す前の版の数
const MAX_PAST = 10

export const joinPast = (newer: string[], older: string[]): string[] =>
  [...new Set([...newer, ...older])].slice(0, MAX_PAST)

// 中身が、known のときのままか、それより古いか
const isBehind = ({ rev = '' }: Page, known: CloudPage | undefined): boolean =>
  !!known && (rev === known.rev || known.past.includes(rev))

const mergePage = (
  mine: Page | undefined,
  base: CloudPage | undefined,
  theirs: CloudPage | undefined
): MergedPage[] => {
  if (!mine || !theirs) {
    if (mine) return [{ id: mine.id, name: mine.name, notes: mine.notes, local: mine }]
    return theirs ? [{ id: theirs.id, name: theirs.name, notes: theirs.notes, remote: theirs }] : []
  }
  const { id } = mine
  const name = pickValue(mine.name, base?.name, theirs.name)
  const notes = mergeNotes(mine.notes, base?.notes, theirs.notes) || undefined
  if (mine.rev === theirs.rev) return [{ id, name, notes, local: mine }]
  if (isBehind(mine, base) || isBehind(mine, theirs)) return [{ id, name, notes, remote: theirs }]
  if (theirs.rev === base?.rev) return [{ id, name, notes, local: mine }]
  // 手元で全部消していても、描いてある方が残っていれば足りる
  if (isEmptyPage(mine)) return [{ id, name, notes, remote: theirs }]
  return [
    { id, name: theirs.name, notes: theirs.notes, remote: theirs },
    { id: createPageId(), name: mine.name, notes: mine.notes, local: mine },
  ]
}

// 手元の版が、クラウドで別のページに分けられていれば、手元のページ
const findMoved = (mine: Page[], theirs: CloudPage[], copy: CloudPage): Page | undefined =>
  mine.find(
    ({ id, rev }) =>
      rev === copy.rev && theirs.some((page) => page.id === id && page.past.includes(copy.rev))
  )

const mergeComponent = (
  mine: ComponentDefinition | undefined,
  base: CloudComponent | undefined,
  theirs: CloudComponent | undefined
): MergedComponent[] => {
  if (!mine || !theirs) {
    if (mine) return [{ id: mine.id, name: mine.name, local: mine }]
    return theirs ? [{ id: theirs.id, name: theirs.name, remote: theirs }] : []
  }
  const { id } = mine
  const name = pickValue(mine.name, base?.name, theirs.name)
  const rev = componentRev(mine)
  const isMine =
    rev === theirs.rev ||
    theirs.rev === base?.rev ||
    (rev !== base?.rev && mine.version > theirs.version)
  return [isMine ? { id, name, local: mine } : { id, name, remote: theirs }]
}

// クラウドには無いページの名前が、クラウドのページと同じなら、後ろに番号を付けて見分けられるようにする
const nameAdded = (pages: MergedPage[], isAdded: (page: MergedPage) => boolean): MergedPage[] => {
  const known = pages.filter((page) => !isAdded(page))
  const names = new Set(known.map(({ name }) => name))
  const named: { name: string }[] = [...pages]
  return pages.map((page) => {
    if (!isAdded(page) || !names.has(page.name)) return page
    const name = uniquePageName(named, page.name)
    named.push({ name })
    return { ...page, name }
  })
}

// 手元で作ったトークンを、クラウドにある同じものに読み替える
const usesAlias = (text: string | null, aliases: TokenAliases): text is string =>
  !!text && [...aliases.keys()].some((id) => text.includes(id))

const readPageRefs = (page: Page, aliases: TokenAliases): Page => {
  if (!usesAlias(page.canvasData, aliases)) return page
  try {
    const canvas = replaceTokenRefs(JSON.parse(page.canvasData) as object, aliases)
    return { ...page, canvasData: JSON.stringify(canvas), rev: createPageRev() }
  } catch {
    // 壊れていて読めないページは、そのまま残す
    return page
  }
}

const readComponentRefs = (
  component: ComponentDefinition,
  aliases: TokenAliases
): ComponentDefinition =>
  aliases.size > 0 && usesAlias(JSON.stringify(component), aliases)
    ? {
        ...mapContents(component, (node) => replaceTokenRefs(node, aliases)),
        version: nextVersion(component.version),
      }
    : component

// 手元とクラウドを合わせた内容を決める。どこも書き換えない
export const mergeBoard = ({ local, base, remote, removedIds }: MergeSource): MergedBoard => {
  // 前の内容が分からないときも、どの端末も始まりは空のボードだったものとして比べる
  const before = base ?? createBoardContent()
  const { tokens, aliases } = mergeCloudTokens(local.tokens, before.tokens, remote.tokens)
  const isSameMeta = (a: { name: string; notes?: string }, b: { name: string; notes?: string }) =>
    a.name === b.name && (a.notes ?? '') === (b.notes ?? '')

  const pages = mergeLists<Page, CloudPage, MergedPage>(
    {
      mine: local.pages
        // 初めてつなぐときは、試しに描いて消しただけの空のページを、ほかの端末に増やさない
        .filter((page) => !(base ? isUntouchedPage : isBlankPage)(page))
        // 以前の版で描いたページには、まだ版が無い
        .map((page) => readPageRefs(page.rev ? page : { ...page, rev: createPageRev() }, aliases)),
      base: before.pages,
      theirs: remote.pages,
    },
    {
      removedIds,
      isKept: (page, known) => isBehind(page, known) && isSameMeta(page, known),
      isKeptInCloud: (page, known) => page.rev === known.rev && isSameMeta(page, known),
      merge: (mine, known, theirs) => {
        const moved = !mine && theirs && findMoved(local.pages, remote.pages, theirs)
        if (!moved) return mergePage(mine, known, theirs)
        return [{ id: theirs.id, name: theirs.name, notes: theirs.notes, local: moved }]
      },
    }
  )
  const components = mergeLists<ComponentDefinition, CloudComponent, MergedComponent>(
    {
      mine: local.components.map((component) => readComponentRefs(component, aliases)),
      base: before.components,
      theirs: remote.components,
    },
    {
      removedIds,
      isKept: (item, known) => componentRev(item) === known.rev && item.name === known.name,
      isKeptInCloud: (item, known) => item.rev === known.rev && item.name === known.name,
      merge: mergeComponent,
    }
  )
  const copies = new Map(
    pages.flatMap(({ id, local: page }) => (page && page.id !== id ? [[page.id, id]] : []))
  )
  const isAdded = ({ id }: MergedPage) => !remote.pages.some((page) => page.id === id)
  return { pages: nameAdded(pages, isAdded), components, tokens, copies }
}
