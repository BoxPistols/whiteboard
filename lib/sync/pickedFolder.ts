import { isRecord } from '../editor/rawValue'
import { loadFolderRecords, saveFolderRecord } from '../storage'
import { CloudError } from './cloudError'
import type { CloudAccount, CloudFolder } from './cloudTypes'
import { LIST_FILE } from './deviceLists'
import { createLocalFolder, openSubfolder } from './localFolder'

// 利用者が選んだ、パソコンのフォルダ。OneDrive や iCloud Drive などのアプリが、ほかの端末と同期する。
// ブラウザは、選んだフォルダへの鍵（handle）だけを渡し、場所は教えない

// 選んだフォルダの中に作るフォルダ。名前を変えると、これまでの内容が見えなくなる
const APP_FOLDER = 'The White Board'
// 端末ごとの一覧と、ページや部品の中身
const LISTS_FOLDER = 'devices'
const FILES_FOLDER = 'files'

interface FolderRecord {
  // つながり（CloudLink）の account.id
  accountId: string
  handle: FileSystemDirectoryHandle
  // 選んだのが、このアプリのフォルダそのものか
  isAppFolder: boolean
  // このアプリのフォルダ。同じ所を選び直したかを、これで見分ける
  appFolder: FileSystemDirectoryHandle
}

export interface PickedFolder {
  lists: CloudFolder
  files: CloudFolder
}

const isFolderRecord = (raw: unknown): raw is FolderRecord =>
  isRecord(raw) &&
  typeof raw.accountId === 'string' &&
  typeof raw.isAppFolder === 'boolean' &&
  isRecord(raw.handle) &&
  isRecord(raw.appFolder)

const readRecords = async (): Promise<FolderRecord[]> =>
  (await loadFolderRecords()).filter(isFolderRecord)

const isNamed = (error: unknown, name: string): boolean =>
  error instanceof DOMException && error.name === name

// 端末の一覧が中にあれば、名前を変えていても、このアプリのフォルダ
const hasLists = async (folder: FileSystemDirectoryHandle): Promise<boolean> => {
  try {
    const lists = await folder.getDirectoryHandle(LISTS_FOLDER)
    for await (const [name] of lists.entries()) if (LIST_FILE.test(name)) return true
  } catch {
    // 無いか、読めない
  }
  return false
}

const openAppFolder = ({ handle, isAppFolder }: Pick<FolderRecord, 'handle' | 'isAppFolder'>) =>
  isAppFolder ? Promise.resolve(handle) : openSubfolder(handle, APP_FOLDER)

const askForAccess = async (handle: FileSystemDirectoryHandle): Promise<boolean> =>
  !handle.requestPermission || (await handle.requestPermission({ mode: 'readwrite' })) === 'granted'

// パソコンの Chrome と Edge などで使える
export const canPickFolder = (): boolean =>
  typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'

const showPicker = async (): Promise<FileSystemDirectoryHandle | null> => {
  try {
    return (await window.showDirectoryPicker?.({ id: 'sync', mode: 'readwrite' })) ?? null
  } catch (error) {
    if (isNamed(error, 'AbortError')) return null
    throw new CloudError('denied')
  }
}

// 前に選んだフォルダと同じ所か。親のフォルダを選んでも、中の「The White Board」を選んでも、同じ所になる
const findRecord = async (
  appFolder: FileSystemDirectoryHandle
): Promise<FolderRecord | undefined> => {
  for (const record of await readRecords()) {
    // 比べられないほど壊れた記録のために、つなげなくなることが無いようにする
    if (await record.appFolder.isSameEntry(appFolder).catch(() => false)) return record
  }
}

// フォルダを選んでもらい、次に開いたときのために覚える。取りやめたら null。
// ボタンを押したときなど、利用者の操作から呼ばないと、ブラウザに断られる
export const pickFolder = async (): Promise<CloudAccount | null> => {
  const handle = await showPicker()
  if (!handle) return null
  if (!(await askForAccess(handle))) throw new CloudError('denied')
  const isAppFolder = handle.name === APP_FOLDER || (await hasLists(handle))
  const appFolder = await openAppFolder({ handle, isAppFolder })
  try {
    // 前と同じ所なら、続きから合わせる。前の記録を読めないまま、新しい所として始めない
    const accountId = (await findRecord(appFolder))?.accountId ?? crypto.randomUUID()
    const record: FolderRecord = { accountId, handle, isAppFolder, appFolder }
    await saveFolderRecord(accountId, record)
    return { place: 'folder', id: accountId, name: handle.name }
  } catch {
    throw new CloudError('unsaved')
  }
}

const loadRecord = async (id: string): Promise<FolderRecord> => {
  const record = (await readRecords()).find(({ accountId }) => accountId === id)
  if (!record) throw new CloudError('gone')
  return record
}

// 前に選んだフォルダを、もう一度使ってよいか確かめてもらう。これも、利用者の操作から呼ぶ
export const requestFolderAccess = async (accountId: string): Promise<boolean> =>
  askForAccess((await loadRecord(accountId)).handle)

export const openPickedFolder = (accountId: string): PickedFolder => {
  let record: Promise<FolderRecord> | null = null
  const load = () => {
    record ??= loadRecord(accountId).catch((error: unknown) => {
      record = null
      throw error
    })
    return record
  }
  const open = (name: string) =>
    createLocalFolder(async () => openSubfolder(await openAppFolder(await load()), name))
  return { lists: open(LISTS_FOLDER), files: open(FILES_FOLDER) }
}
