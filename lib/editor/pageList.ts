import type { Page } from '../storeHelpers'
import { nextNumberedName } from './numberedName'
import { PAGE_LABELS } from './labels'

export const DEFAULT_PAGE_ID = 'page-1'

export const createPageId = (): string => `page-${crypto.randomUUID()}`

export const createDefaultPages = (): Page[] => [
  { id: DEFAULT_PAGE_ID, name: `${PAGE_LABELS.defaultName} 1`, canvasData: null, layers: [] },
]

const hasNoObjects = (canvasData: string | null): boolean => {
  if (!canvasData) return true
  try {
    return (JSON.parse(canvasData) as { objects?: unknown[] }).objects?.length === 0
  } catch {
    return false
  }
}

export const isEmptyPage = ({ canvasData, layers }: Page): boolean =>
  !layers?.length && hasNoObjects(canvasData)

// 名前もメモも付けていない、空の最初のページか（描いたものを全部消した後も含む）
export const isBlankPage = (page: Page): boolean =>
  !page.notes && page.name === createDefaultPages()[0].name && isEmptyPage(page)

// 開いただけで、まだ何もしていない最初のページか
export const isUntouchedPage = (page: Page): boolean => !page.rev && isBlankPage(page)

// まだ使われていない番号を付ける
export const nextPageName = (pages: Page[]): string =>
  nextNumberedName(PAGE_LABELS.defaultName, pages)

// 同じ名前のページがあれば、後ろに番号を付けて見分けられるようにする
export const uniquePageName = (pages: Pick<Page, 'name'>[], name: string): string => {
  const names = new Set(pages.map((p) => p.name))
  if (!names.has(name)) return name
  let number = 2
  while (names.has(`${name} (${number})`)) number += 1
  return `${name} (${number})`
}

// id のページを index 番目へ移す。順番が変わらなければ、同じ配列を返す
export const reorderPages = (pages: Page[], id: string, index: number): Page[] => {
  const from = pages.findIndex((page) => page.id === id)
  const to = Math.min(Math.max(index, 0), pages.length - 1)
  if (from < 0 || from === to) return pages
  const rest = pages.filter((page) => page.id !== id)
  return [...rest.slice(0, to), pages[from], ...rest.slice(to)]
}

export const hasSameContent = (a: Page, b: Page): boolean =>
  a.canvasData === b.canvasData && JSON.stringify(a.layers) === JSON.stringify(b.layers)

const isDuplicate = (existing: Page, page: Page): boolean => {
  const isSameNotes = !page.notes || page.notes === existing.notes
  return isSameNotes && (!page.canvasData || hasSameContent(existing, page))
}

// 別に控えてあったページを後ろに加える。中身やメモの違う同じページがあるときは、どちらも残す
export const appendPages = (pages: Page[], extra: Page[]): Page[] =>
  extra.reduce((all, page) => {
    const existing = all.find((p) => p.id === page.id)
    // 前に加えた分と同じ内容のことも多い（読めなかったタブが、同じ内容を控え直したときなど）
    if (existing && all.some((p) => isDuplicate(p, page))) return all
    const name = uniquePageName(all, page.name)
    return [...all, { ...page, name, ...(existing && { id: createPageId() }) }]
  }, pages)

// 保存されているページに合わせる。ただし open のページは、手元の内容を残す
export const mergeSavedPages = (saved: Page[], open: Page): Page[] => {
  if (!saved.some((page) => page.id === open.id)) return [...saved, open]
  return saved.map((page) =>
    page.id === open.id
      ? { ...page, canvasData: open.canvasData, layers: open.layers, rev: open.rev }
      : page
  )
}
