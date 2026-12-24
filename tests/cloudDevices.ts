import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { createDefaultPages, createPageId } from '@/lib/editor/pageList'
import { createPageRev, type Page } from '@/lib/storeHelpers'
import { CloudError } from '@/lib/sync/cloudError'
import type { BoardContent, CloudBoard, CloudFolder } from '@/lib/sync/cloudTypes'
import type { DeviceBoard } from '@/lib/sync/deviceBoard'
import { createDeviceLists } from '@/lib/sync/deviceLists'
import type { LocalBoard } from '@/lib/sync/mergeBoard'
import { createSharedList } from '@/lib/sync/sharedList'
import { createBoardSync } from '@/lib/sync/syncBoard'
import type { BoardList } from '@/lib/sync/syncTypes'
import { createEmptyTokensData } from '@/lib/tokens/tokenConstants'
import type { DesignToken } from '@/lib/tokens/tokenTypes'

// クラウドのフォルダと、それを使う端末の代わり

export interface StoredFile {
  text: string
  tag: string
  modifiedAt: number
}

export class MemoryFolder implements CloudFolder {
  files = new Map<string, StoredFile>()
  // 端末の時計とは別に進む
  now = 1_000_000
  writes: string[] = []
  reads: string[] = []
  // 書く・読む前に割り込む
  onWrite: ((name: string) => void | Promise<void>) | null = null
  onOpen: ((name: string) => void | Promise<void>) | null = null
  private count = 0

  prepare = async () => {}

  open = async (name: string) => {
    await this.onOpen?.(name)
    const file = this.files.get(name)
    if (!file) return null
    this.reads.push(name)
    return { tag: file.tag, readText: async () => file.text }
  }

  write: CloudFolder['write'] = async (name, text, tag, beforeSend) => {
    await this.onWrite?.(name)
    beforeSend?.()
    const current = this.files.get(name)
    if (tag !== undefined && (current?.tag ?? null) !== tag) throw new CloudError('changed')
    this.writes.push(name)
    this.count += 1
    this.now += 1000
    const file = { text, tag: `tag-${this.count}`, modifiedAt: this.now }
    this.files.set(name, file)
    return file.tag
  }

  list = async () =>
    [...this.files].map(([name, { tag, modifiedAt }]) => ({ name, tag, modifiedAt }))

  remove = async (name: string, tag: string) => {
    const current = this.files.get(name)
    if (!current) throw new CloudError('missing')
    if (current.tag !== tag) throw new CloudError('changed')
    this.files.delete(name)
  }

  get board(): CloudBoard {
    return JSON.parse(this.files.get('board.json')?.text ?? 'null') as CloudBoard
  }
}

export const canvasOf = (...texts: string[]): string =>
  JSON.stringify({ objects: texts.map((text) => ({ type: 'textbox', text })) })

export const textsOf = ({ canvasData }: Page): string[] =>
  canvasData
    ? (JSON.parse(canvasData) as { objects: { text: string }[] }).objects.map(({ text }) => text)
    : []

const layerOf = (id: string) => ({
  id,
  name: id,
  visible: true,
  locked: false,
  objectId: id,
  type: 'TEXT' as const,
})

class BaseDevice<B extends BoardContent> {
  board: LocalBoard = {
    pages: createDefaultPages(),
    components: [],
    tokens: createEmptyTokensData(),
  }
  base: B | null = null
  removedIds = new Set<string>()
  isBusy = false
  // ページを分けたとき、開いていたページの行き先
  copies: ReadonlyMap<string, string> = new Map()
  replaceCount = 0
  sync: () => Promise<{ copyCount: number }>

  constructor(folder: CloudFolder, list: BoardList<B>) {
    this.sync = createBoardSync({
      folder,
      list,
      access: {
        read: () => (this.isBusy ? null : this.board),
        replace: async (next, copies) => {
          this.board = next
          this.copies = copies
          this.replaceCount += 1
        },
      },
      memory: {
        readBase: async () => this.base,
        writeBase: async (base) => {
          this.base = base
        },
        readRemovedIds: () => new Set(this.removedIds),
        forgetRemovedIds: (ids) => ids.forEach((id) => this.removedIds.delete(id)),
      },
    })
  }

  get names(): string[] {
    return this.board.pages.map(({ name }) => name)
  }

  get texts(): string[][] {
    return this.board.pages.map(textsOf)
  }

  page(name: string): Page {
    const page = this.board.pages.find((p) => p.name === name)
    if (!page) throw new Error(`No page: ${name}`)
    return page
  }

  update(id: string, patch: Partial<Page>): void {
    const pages = this.board.pages.map((p) => (p.id === id ? { ...p, ...patch } : p))
    this.board = { ...this.board, pages }
  }

  write(name: string, ...texts: string[]): void {
    this.update(this.page(name).id, {
      canvasData: canvasOf(...texts),
      layers: texts.map(layerOf),
      rev: createPageRev(),
    })
  }

  add(name: string, ...texts: string[]): Page {
    const page: Page = {
      id: createPageId(),
      name,
      canvasData: canvasOf(...texts),
      layers: texts.map(layerOf),
      rev: createPageRev(),
    }
    this.board = { ...this.board, pages: [...this.board.pages, page] }
    return page
  }

  remove(name: string): void {
    const { id } = this.page(name)
    this.removedIds.add(id)
    this.board = { ...this.board, pages: this.board.pages.filter((p) => p.id !== id) }
  }

  setComponents(components: ComponentDefinition[]): void {
    this.board.components.forEach(({ id }) => {
      if (!components.some((c) => c.id === id)) this.removedIds.add(id)
    })
    this.board = { ...this.board, components }
  }

  setTokens(...tokens: DesignToken[]): void {
    this.board = { ...this.board, tokens: { ...this.board.tokens, tokens } }
  }
}

// OneDrive にサインインした端末
export class Device extends BaseDevice<CloudBoard> {
  constructor(folder: CloudFolder) {
    super(folder, createSharedList(folder))
  }
}

export interface Disk {
  lists: MemoryFolder
  files: MemoryFolder
}

// 同期アプリのフォルダにつないだ端末
export class FolderDevice extends BaseDevice<DeviceBoard> {
  constructor(readonly disk: Disk) {
    super(disk.files, createDeviceLists(disk.lists, disk.files))
  }

  // 画面を開き直す。控えとボードは残る
  reopen(): FolderDevice {
    const next = new FolderDevice(this.disk)
    next.board = this.board
    next.base = this.base
    next.removedIds = this.removedIds
    return next
  }
}
