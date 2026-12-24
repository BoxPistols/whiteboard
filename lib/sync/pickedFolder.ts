import { isRecord } from '../editor/rawValue'
import { loadFolderRecord, saveFolderRecord } from '../storage'
import { CloudError } from './cloudError'
import type { CloudAccount, CloudFolder } from './cloudTypes'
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
}

export interface PickedFolder {
  lists: CloudFolder
  files: CloudFolder
}

const readRecord = async (): Promise<FolderRecord | null> => {
  const raw = await loadFolderRecord()
  if (!isRecord(raw) || typeof raw.accountId !== 'string' || !isRecord(raw.handle)) return null
  const handle: unknown = raw.handle
  return {
    accountId: raw.accountId,
    handle: handle as FileSystemDirectoryHandle,
    isAppFolder: raw.isAppFolder === true,
  }
}

const isNamed = (error: unknown, name: string): boolean =>
  error instanceof DOMException && error.name === name

const hasFolder = async (parent: FileSystemDirectoryHandle, name: string): Promise<boolean> => {
  try {
    await parent.getDirectoryHandle(name)
    return true
  } catch {
    return false
  }
}

const openAppFolder = ({ handle, isAppFolder }: Omit<FolderRecord, 'accountId'>) =>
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

// フォルダを選んでもらい、次に開いたときのために覚える。取りやめたら null。
// ボタンを押したときなど、利用者の操作から呼ばないと、ブラウザに断られる
export const pickFolder = async (): Promise<CloudAccount | null> => {
  const handle = await showPicker()
  if (!handle) return null
  if (!(await askForAccess(handle))) throw new CloudError('denied')
  const isAppFolder =
    handle.name === APP_FOLDER ||
    ((await hasFolder(handle, LISTS_FOLDER)) && (await hasFolder(handle, FILES_FOLDER)))
  await openAppFolder({ handle, isAppFolder })
  const known = await readRecord().catch(() => null)
  // 前と同じフォルダなら、続きから合わせる
  const isSame = !!known && (await known.handle.isSameEntry(handle).catch(() => false))
  const accountId = isSame ? known.accountId : crypto.randomUUID()
  try {
    await saveFolderRecord({ accountId, handle, isAppFolder } satisfies FolderRecord)
  } catch {
    throw new CloudError('unsaved')
  }
  return { place: 'folder', id: accountId, name: handle.name }
}

const loadRecord = async (accountId: string): Promise<FolderRecord> => {
  const record = await readRecord()
  if (record?.accountId !== accountId) throw new CloudError('gone')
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
