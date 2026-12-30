// ページと部品の保存。localStorage には5MBの上限があるため、画像も含む内容は IndexedDB に入れる

import {
  readItem,
  readJson,
  removeItem,
  toWriteError,
  writeItem,
  writeJson,
  type WriteError,
} from './dom/safeStorage'
import { appendPages } from './editor/pageList'
import { mergeCopy, readCopy, writeCopy, type Append, type Item, type Known } from './savedCopy'
import type { Page } from './storeHelpers'

const DB_NAME = 'twb-whiteboard'
// 上げると onupgradeneeded がストアを作り直し、保存済みの内容が消える
const DB_VERSION = 2
const STORE_NAME = 'pages'
// 接続が切れたときに、開き直して試すまでの時間
const RETRY_DELAYS_MS = [50, 300]

interface Place {
  // IndexedDB での名前
  name: string
  // IndexedDB に書けなかったとき、最新の内容を localStorage に控える名前
  latest: string
  // 前の内容を読めないまま描いた分を、localStorage に控える名前（以前の版の保存先でもある）。
  // 読めなかったタブがいくつもあれば、ここを通じて内容をそろえる
  extra: string
}

const PAGES: Place = { name: 'all', latest: 'twb-pages-latest', extra: 'twb-pages' }
const PROBE_KEY = 'twb-probe'
const LIBRARY_PREFIX = 'twb-library-'
const SYNC_NAME = 'twb-sync'
const FOLDER_PREFIX = 'twb-sync-folder'
const LATEST_SUFFIX = '-latest'

const libraryPlace = (name: string): Place => {
  const key = LIBRARY_PREFIX + name
  return { name: key, latest: key + LATEST_SUFFIX, extra: key }
}

// 保存するもの。ページと、ページ以外の一覧（部品）
export type SavedRecord = 'pages' | 'library'

// --- 保存の状態 ---

// 保存できない理由。unreadable は、前の内容を読めないため、上書きせずに別に控えている状態
export type SaveError = WriteError | 'unreadable'

type SaveStatusListener = (record: SavedRecord, error: SaveError | null) => void
const listeners = new Set<SaveStatusListener>()

// 保存を終えるたびに呼ばれる。できなかったときは、その理由を渡す
export function onSaveStatusChange(listener: SaveStatusListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const notifyStatus = (record: SavedRecord, error: SaveError | null): void =>
  listeners.forEach((listener) => listener(record, error))

// --- ほかのタブとの連絡 ---

let channel: BroadcastChannel | null = null

const getChannel = (): BroadcastChannel | null => {
  if (typeof BroadcastChannel === 'undefined') return null
  channel ??= new BroadcastChannel(DB_NAME)
  return channel
}

// 同じボードを開いている別のタブで、保存が終わったときに呼ばれる
export function onSavedElsewhere(listener: (record: SavedRecord) => void): () => void {
  const target = getChannel()
  const handleMessage = (e: MessageEvent<SavedRecord>) => listener(e.data)
  // 書き終える前に閉じたタブは知らせを送れないため、控えが残ったことで気付く
  const handleStorage = ({ key, newValue }: StorageEvent) => {
    if (!key || !newValue) return
    if (key === PAGES.latest) listener('pages')
    else if (key.startsWith(LIBRARY_PREFIX) && key.endsWith(LATEST_SUFFIX)) listener('library')
  }
  target?.addEventListener('message', handleMessage)
  window.addEventListener('storage', handleStorage)
  return () => {
    target?.removeEventListener('message', handleMessage)
    window.removeEventListener('storage', handleStorage)
  }
}

const announce = (record: SavedRecord): void => getChannel()?.postMessage(record)

// --- IndexedDB ---

let connection: Promise<IDBDatabase> | null = null

const openDB = (): Promise<IDBDatabase> => {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      // v1の個別レコード形式のストアがあれば削除
      if (db.objectStoreNames.contains(STORE_NAME)) db.deleteObjectStore(STORE_NAME)
      db.createObjectStore(STORE_NAME)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return connection
}

type StoreAction<T> = (store: IDBObjectStore) => IDBRequest<T>

const transact = <T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: StoreAction<T>
): Promise<T> =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode)
    const request = action(tx.objectStore(STORE_NAME))
    // 容量が足りないときは error が起きず、abort だけが届く
    tx.onabort = () => reject(tx.error ?? request.error)
    if (mode === 'readonly') {
      // 読むときは commit を呼ばない。Chrome では、大きな内容だと、結果より先に complete が届く
      request.onsuccess = () => resolve(request.result)
      return
    }
    tx.oncomplete = () => resolve(request.result)
    // 続けて頼むことは無いので、すぐに確定させる。閉じる直前の保存が打ち切られにくくなる
    try {
      tx.commit()
    } catch {
      // 1件の上限（Chrome では約127MB）を超えると、頼んだ時点で打ち切られている。理由は abort で届く
    }
  })

const access = async <T>(
  mode: IDBTransactionMode,
  action: StoreAction<T>,
  isOutdated: () => boolean = () => false,
  attempt = 0
): Promise<T> => {
  try {
    return await transact(await openDB(), mode, action)
  } catch (error) {
    connection = null
    const delay = RETRY_DELAYS_MS[attempt]
    if (delay === undefined || toWriteError(error) === 'full') throw error
    await new Promise((resolve) => setTimeout(resolve, delay))
    if (isOutdated()) throw error
    return access(mode, action, isOutdated, attempt + 1)
  }
}

// --- 読み書き ---

// 最初に開いたとき、前の内容を読めたか。
// 読めなかったときは、空のボードで上書きしてしまわないよう、開き直すまで IndexedDB に書かない
const isReadable = new Map<string, boolean>()
// 続けて保存したとき、古い方のやり直しが新しい内容を上書きしないようにするための番号
const turns = new Map<string, number>()
// 書き終えていない内容。控えるときは keep を呼ぶ
const unsaved = new Map<string, { keep: () => Error | null }>()
// この画面が知っている、IndexedDB の内容
const knowns = new Map<string, Known>()
// 控え（extra）を合わせた内容を、まだ書き終えていないもの。値は、合わせた控えの文字列。
// 書けたら控えを消す。ただし、その間に読めなかったタブが書き足していれば、次に開くときのために残す
const merged = new Map<string, string | null>()
// 前の内容を読めないまま開いたときの、続きのもとにした控え（latest）の文字列
const continued = new Map<string, string | null>()
// 前の内容を読めないまま開いたときの、手元の内容
const blindItems = new Map<string, Item[]>()

const hasDB = (): boolean => typeof indexedDB !== 'undefined'

const knownOf = ({ name }: Place): Known => {
  const known = knowns.get(name) ?? { started: new Map<number, Item[]>() }
  knowns.set(name, known)
  return known
}

// 書き終えた内容を覚える。それより前に始めた保存は、もう残っていない
const rememberSaved = (place: Place, turn: number, items: Item[]): void => {
  const { started } = knownOf(place)
  if (!started.has(turn)) return
  knownOf(place).saved = items
  ;[...started.keys()].filter((t) => t <= turn).forEach((t) => started.delete(t))
}

const isUnreadable = (place: Place): boolean => hasDB() && isReadable.get(place.name) === false

// 前の内容を読めないまま描いた分。以前の版も読み書きするため、一覧のまま残す。
// すべて消した後の空の一覧と、控えが無いとき（null）は区別する
const readExtra = <T>({ extra }: Place): T[] | null => {
  const items = readJson(extra)
  return Array.isArray(items) ? (items as T[]) : null
}

const writeExtra = ({ name, latest, extra }: Place, items: Item[]): Error | null => {
  blindItems.set(name, items)
  const error = writeJson(extra, items)
  const base = continued.get(name)
  if (!error || !base || readItem(latest) !== base) return error
  // もとにした控えの内容は items に入っている。両方を置く空きが無ければ、置き換える
  removeItem(latest)
  const retried = writeJson(extra, items)
  if (retried) writeItem(latest, base)
  return retried
}

// 書き終えたら true。後から始めた保存があれば、結果はそちらに任せて false
const write = async (place: Place, items: Item[]): Promise<boolean> => {
  const turn = (turns.get(place.name) ?? 0) + 1
  turns.set(place.name, turn)
  const isOutdated = () => turns.get(place.name) !== turn
  const canUseDB = isReadable.get(place.name) === true
  const keep = () =>
    canUseDB ? writeCopy(place.latest, items, knownOf(place)) : writeExtra(place, items)
  unsaved.set(place.name, { keep })
  const finish = (): true => {
    unsaved.delete(place.name)
    const extra = merged.get(place.name)
    if (extra && readItem(place.extra) === extra) removeItem(place.extra)
    merged.delete(place.name)
    return true
  }
  if (canUseDB) {
    const { started } = knownOf(place)
    started.set(turn, items)
    try {
      await access('readwrite', (store) => store.put(items, place.name), isOutdated)
      rememberSaved(place, turn, items)
      if (isOutdated()) return false
      removeItem(place.latest)
      return finish()
    } catch (error) {
      started.delete(turn)
      if (isOutdated()) return false
      console.warn('IndexedDB save failed, falling back to localStorage:', error)
    }
  }
  const error = keep()
  if (error) throw error
  return finish()
}

// 保存してある内容と、控えの続きに、控えの後にほかで保存された内容を合わせたか
const readSaved = async <T extends Item>(
  place: Place,
  append: Append<T>
): Promise<{ items: T[]; isMerged: boolean }> => {
  const latest = readCopy<T>(place.latest)
  let saved: T[] | null = null
  let isRead = false
  try {
    if (hasDB()) {
      saved = (await access<T[] | undefined>('readonly', (store) => store.get(place.name))) ?? null
      isRead = true
      knownOf(place).saved = saved ?? []
    }
  } catch (error) {
    console.warn('IndexedDB load failed:', error)
    // 開いた後の読み直しなら、空だったことにせず、いま手元にある内容を使い続けてもらう
    if (isReadable.get(place.name) && !latest) throw error
  }
  // 控え（latest）が読めても、IndexedDB の内容を確かめられなければ、上書きしない
  if (!isReadable.has(place.name)) isReadable.set(place.name, isRead)
  const items = latest ? mergeCopy(latest, saved ?? [], append) : (saved ?? [])
  return { items, isMerged: !!latest && items !== latest.items }
}

// 前の内容を読めないまま開いたとき（IndexedDB の無いブラウザも同じ）は、控え（extra）だけを使う。
// 控えが無ければ、手元の内容か、書き終えていなかった分（latest）の続きから始める
const loadBlind = <T extends Item>(place: Place, latest: T[]): T[] => {
  const extra = readExtra<T>(place)
  const known = blindItems.get(place.name) as T[] | undefined
  if (!extra && !known) continued.set(place.name, readItem(place.latest))
  const items = extra ?? known ?? latest
  blindItems.set(place.name, items)
  return items
}

const load = async <T extends Item>(
  record: SavedRecord,
  place: Place,
  append: Append<T>
): Promise<T[]> => {
  const isFirst = !isReadable.has(place.name)
  if (isReadable.get(place.name) === false) return loadBlind<T>(place, [])
  const { items: saved, isMerged } = await readSaved<T>(place, append)
  if (!isReadable.get(place.name)) return loadBlind(place, saved)
  // 開いた後の読み直しでは合わせない。読めなかったタブが描き続けている間、書かれるたびにページが増える
  const extra = isFirst ? (readExtra<T>(place) ?? []) : []
  if (extra.length === 0 && !isMerged) return saved
  if (extra.length > 0) merged.set(place.name, readItem(place.extra))
  const items = append(saved, extra)
  try {
    // 開いたままのほかのタブが、合わせる前の内容で上書きしないように知らせる
    if (await write(place, items)) announce(record)
  } catch (error) {
    // 容量が足りずに書けなくても、読めた内容は返す（空のボードで上書きさせないため）
    notifyStatus(record, toWriteError(error))
  }
  return items
}

// --- 公開API ---

// 閉じる直前に呼ぶ。IndexedDB への書き込みは閉じると途中で打ち切られることがあるため、
// 書き終えていない内容を localStorage に控える。控えきれないものがあれば false
export const keepUnsaved = (): boolean =>
  [...unsaved.values()].map(({ keep }) => !keep()).every(Boolean)

// 最後に始めた保存
const running = new Map<SavedRecord, Promise<void>>()

const save = (record: SavedRecord, place: Place, items: Item[]): Promise<void> => {
  const task = runSave(record, place, items)
  running.set(record, task)
  return task
}

// いまの内容が保存されるまで待つ。保存できなければ例外になる
export const waitForSaves = async (): Promise<void> => {
  const tasks = [...running.values()]
  await Promise.all(tasks)
  // 待っている間に次の保存が始まったら、それも待つ
  if ([...running.values()].some((task) => !tasks.includes(task))) await waitForSaves()
}

const runSave = async (record: SavedRecord, place: Place, items: Item[]): Promise<void> => {
  try {
    if (!(await write(place, items))) return
  } catch (error) {
    notifyStatus(record, toWriteError(error))
    throw error
  }
  notifyStatus(record, isUnreadable(place) ? 'unreadable' : null)
  announce(record)
}

export const savePagesToDB = (pages: Page[]): Promise<void> => save('pages', PAGES, pages)

// 前の内容を読めなくても、これから描く分を localStorage に控えられるか
const canKeep = (): boolean => {
  const error = writeItem(PROBE_KEY, '1')
  removeItem(PROBE_KEY)
  return !error
}

export async function loadPagesFromDB(): Promise<Page[] | null> {
  const pages = await load('pages', PAGES, appendPages)
  // ブラウザの設定で保存を禁じられているときは、開き直しても直らない
  if (isUnreadable(PAGES)) notifyStatus('pages', canKeep() ? 'unreadable' : 'blocked')
  return pages.length > 0 ? pages : null
}

// クラウドとの同期の控え。ページと同じ所に置き、片方だけが消えないようにする
export const saveSyncRecord = async (value: unknown): Promise<void> => {
  await access('readwrite', (store) => store.put(value, SYNC_NAME))
}

export const loadSyncRecord = (): Promise<unknown> =>
  access<unknown>('readonly', (store) => store.get(SYNC_NAME))

// 同期するフォルダへの鍵。文字列にできず、localStorage には置けない。
// つなぎ直すのに失敗しても前のフォルダを使えるよう、選んだフォルダごとに残す
export const saveFolderRecord = async (id: string, value: unknown): Promise<void> => {
  await access('readwrite', (store) => store.put(value, `${FOLDER_PREFIX}/${id}`))
}

export const loadFolderRecords = (): Promise<unknown[]> =>
  access<unknown[]>('readonly', (store) =>
    store.getAll(IDBKeyRange.bound(`${FOLDER_PREFIX}/`, `${FOLDER_PREFIX}/\uffff`))
  )

export const saveLibraryRecord = (name: string, items: Item[]): Promise<void> =>
  save('library', libraryPlace(name), items)

export const loadLibraryRecord = (name: string): Promise<unknown[]> =>
  load<Item>('library', libraryPlace(name), (saved, extra) => [...saved, ...extra])
