import type { Page } from '../storeHelpers'
import { PAGE_LABELS } from './labels'

export const DEFAULT_PAGE_ID = 'page-1'

export const createPageId = (): string => `page-${crypto.randomUUID()}`

export const createDefaultPages = (): Page[] => [
  { id: DEFAULT_PAGE_ID, name: `${PAGE_LABELS.defaultName} 1`, canvasData: null, layers: [] },
]

// まだ使われていない番号を付ける
export const nextPageName = (pages: Page[]): string => {
  const names = new Set(pages.map((p) => p.name))
  let number = pages.length + 1
  while (names.has(`${PAGE_LABELS.defaultName} ${number}`)) number += 1
  return `${PAGE_LABELS.defaultName} ${number}`
}

// 同じ名前のページがあれば、後ろに番号を付けて見分けられるようにする
export const uniquePageName = (pages: Page[], name: string): string => {
  const names = new Set(pages.map((p) => p.name))
  if (!names.has(name)) return name
  let number = 2
  while (names.has(`${name} (${number})`)) number += 1
  return `${name} (${number})`
}

export const hasSameContent = (a: Page, b: Page): boolean =>
  a.canvasData === b.canvasData && JSON.stringify(a.layers) === JSON.stringify(b.layers)

// 別に控えてあったページを後ろに加える。中身の違う同じページがあるときは、どちらも残す
export const appendPages = (pages: Page[], extra: Page[]): Page[] =>
  extra.reduce((all, page) => {
    const existing = all.find((p) => p.id === page.id)
    if (existing && (!page.canvasData || hasSameContent(existing, page))) return all
    const name = uniquePageName(all, page.name)
    return [...all, { ...page, name, ...(existing && { id: createPageId() }) }]
  }, pages)

// 保存されているページに合わせる。ただし open のページは、手元の内容を残す
export const mergeSavedPages = (saved: Page[], open: Page): Page[] => {
  if (!saved.some((page) => page.id === open.id)) return [...saved, open]
  return saved.map((page) =>
    page.id === open.id ? { ...page, canvasData: open.canvasData, layers: open.layers } : page
  )
}
