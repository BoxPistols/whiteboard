import type { Layer } from '@/types'
import type { ComponentDefinition } from '../components/componentTypes'
import { findRenames, renameLayersInPage } from '../components/instanceNames'
import { readDefinitions } from '../components/library'
import { createDefaultPages, isBlankPage } from '../editor/pageList'
import { isRecord } from '../editor/rawValue'
import type { Page } from '../storeHelpers'
import { CloudError } from './cloudError'
import type { BoardContent, CloudFile, CloudFolder } from './cloudTypes'
import { forEachParallel, readContent } from './contentFiles'
import { toStableText } from './hash'
import {
  mergeBoard,
  type LocalBoard,
  type MergedBoard,
  type MergedComponent,
  type MergedPage,
} from './mergeBoard'
import type { BoardAccess, OpenedBoard, SyncMemory } from './syncTypes'

// クラウドの変更を手元に取り込む

export interface PullResult {
  // 中身のファイルを読めず、取り込めなかったもの
  skippedIds: ReadonlySet<string>
  // 両方の端末で変えていて、別のページに分けた数
  copyCount: number
}

type ReadFile = (file: CloudFile) => unknown

const readPageContent = (raw: unknown): Pick<Page, 'canvasData' | 'layers'> | null => {
  if (!isRecord(raw) || !Array.isArray(raw.layers)) return null
  const { canvasData, layers } = raw
  if (canvasData !== null && typeof canvasData !== 'string') return null
  return { canvasData, layers: layers as Layer[] }
}

const toPage = (merged: MergedPage, readFile: ReadFile): Page | null => {
  const { id, name, notes, local, remote } = merged
  if (local) {
    const isSame = local.id === id && local.name === name && (local.notes ?? '') === (notes ?? '')
    return isSame ? local : { ...local, id, name, notes }
  }
  const content = readPageContent(readFile(remote))
  return content && { id, name, ...content, ...(notes && { notes }), rev: remote.rev }
}

const toComponent = (merged: MergedComponent, readFile: ReadFile): ComponentDefinition | null => {
  const { id, name, local, remote } = merged
  const definition = local ?? readDefinitions([readFile(remote)])[0]
  if (!definition || definition.id !== id) return null
  return definition.name === name ? definition : { ...definition, name }
}

// 取り込んだ後の手元の内容。読めなかったものは、手元に前の版があれば、そのまま残す
const buildLocal = (
  local: LocalBoard,
  merged: MergedBoard,
  readFile: ReadFile
): { next: LocalBoard; skippedIds: Set<string> } => {
  const skippedIds = new Set<string>()
  const keepOld = <T extends { id: string }>(items: T[], id: string): T[] => {
    skippedIds.add(id)
    // 別のページに分けたものは、そちらに残っている
    return merged.copies.has(id) ? [] : items.filter((item) => item.id === id)
  }
  const components = merged.components.flatMap(
    (item) => toComponent(item, readFile) ?? keepOld(local.components, item.id)
  )
  const pages = merged.pages.flatMap(
    (item) => toPage(item, readFile) ?? keepOld(local.pages, item.id)
  )
  const renames = findRenames(local.components, components)
  const unused = local.pages.filter(isBlankPage)
  const blank = unused.length > 0 ? unused : createDefaultPages()
  const isSameTokens = toStableText(merged.tokens) === toStableText(local.tokens)
  return {
    next: {
      pages: pages.length > 0 ? pages.map((page) => renameLayersInPage(page, renames)) : blank,
      components,
      tokens: isSameTokens ? local.tokens : merged.tokens,
    },
    skippedIds,
  }
}

const isSameList = <T>(a: T[], b: T[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i])

const isSameBoard = (a: LocalBoard, b: LocalBoard): boolean =>
  isSameList(a.pages, b.pages) && isSameList(a.components, b.components) && a.tokens === b.tokens

export const createPull = <B extends BoardContent>(
  folder: CloudFolder,
  access: BoardAccess,
  memory: SyncMemory<B>
) => {
  // 受け取ったファイルの中身。操作の途中で入れ替えられなかったとき、次に使う。読めなかったものは null
  const contents = new Map<string, unknown>()

  const download = async (local: LocalBoard, files: (CloudFile & { id: string })[]) => {
    await forEachParallel(files, async (file) => {
      const mine = [...local.pages, ...local.components].find(({ id }) => id === file.id)
      contents.set(file.file, await readContent(folder, file, mine))
    })
    return files.every(({ file }) => contents.get(file) !== null)
  }

  const pull = async (opened: OpenedBoard<B>): Promise<PullResult> => {
    const { board: remote, base } = opened
    const local = access.read()
    if (!local) throw new CloudError('postponed')
    const merged = mergeBoard({ local, base, remote, removedIds: memory.readRemovedIds() })
    const files = [...merged.pages, ...merged.components].flatMap(({ remote: file }) =>
      file && !contents.has(file.file) ? file : []
    )
    if (files.length > 0) {
      const isComplete = await download(local, files)
      // 読んでいる間に一覧が新しくなって、前のファイルが片付けられていることがある
      if (!isComplete && !(await opened.isCurrent())) {
        contents.clear()
        throw new CloudError('changed')
      }
      // 待っている間に手元が変わっていることがあるため、いまの内容で決め直す
      return pull(opened)
    }
    const isAdded = (id: string) => !remote.pages.some((page) => page.id === id)
    if (opened.isAfterOwn && [...merged.copies.values()].some(isAdded)) {
      throw new CloudError('changed')
    }
    const { next, skippedIds } = buildLocal(local, merged, ({ file }) => contents.get(file))
    if (!isSameBoard(local, next)) await access.replace(next, merged.copies)
    contents.clear()
    return { skippedIds, copyCount: merged.copies.size }
  }
  return pull
}
