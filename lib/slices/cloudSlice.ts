import type { StateCreator } from 'zustand'
import { isRecord } from '../editor/rawValue'
import { CLOUD_LABELS, CLOUD_PLACE_LABELS } from '../editor/labels'
import { loadSyncRecord, saveSyncRecord, waitForSaves } from '../storage'
import type { CanvasStore } from '../store'
import { readCloudBoard } from '../sync/cloudBoard'
import type { BoardContent, CloudAccount, CloudFolder, CloudPlace } from '../sync/cloudTypes'
import { CloudError, toCloudProblem, type CloudProblem } from '../sync/cloudError'
import {
  forgetCloudLink,
  forgetRemovedIds,
  linkCloud,
  pauseCloudLink,
  readCloudLink,
  readRemovedIds,
  type CloudLink,
} from '../sync/cloudLink'
import { readDeviceBoard } from '../sync/deviceBoard'
import { createDeviceLists } from '../sync/deviceLists'
import {
  createStoreOpener,
  prepareFirebaseSignIn,
  signInFirebase,
  signOutFirebase,
} from '../sync/firebaseAccount'
import { isFirebaseEnabled } from '../sync/firebaseClient'
import { createFirebaseFolder } from '../sync/firebaseFolder'
import {
  createTokenGetter,
  finishSignIn,
  isOneDriveEnabled,
  isReturningFromSignIn,
  signIn,
  signOut,
} from '../sync/oneDriveAccount'
import { createOneDriveFolder } from '../sync/oneDriveFolder'
import { openPickedFolder, pickFolder, requestFolderAccess } from '../sync/pickedFolder'
import { createSharedList } from '../sync/sharedList'
import { createBoardSync, type SyncResult } from '../sync/syncBoard'
import type { BoardAccess, SyncMemory } from '../sync/syncTypes'
import { getSaveError } from './pagesSlice'

const LOCK_NAME = 'twb-cloud'

export interface CloudSlice {
  // 開いているボードを読み書きする口。ボードを開いていなければ null
  boardAccess: BoardAccess | null
  setBoardAccess: (access: BoardAccess | null) => void
  cloudLink: CloudLink | null
  // いまのつなぐ先。つないでいなければ、最後につなごうとした先
  cloudPlace: CloudPlace
  // サインインや、フォルダを選んでいる途中か
  isCloudConnecting: boolean
  isCloudSyncing: boolean
  // 直っていない問題。次に同期できるまで残る
  cloudProblem: CloudProblem | null
  // この画面で、最後に同期を終えた時刻
  cloudSyncedAt: number | null
  showCloudDialog: boolean
  setShowCloudDialog: (isShown: boolean) => void
  // 前のつながりを読む。サインインから戻ってきたところなら、続きを行う
  startCloud: () => Promise<void>
  // 別のタブでつないだり、やめたりしたときに合わせる
  reloadCloudLink: () => void
  // フォルダを選んでもらうか、サインインしてもらって、つなぐ
  connectCloud: (place: CloudPlace) => Promise<void>
  // 前に選んだフォルダを使ってよいか確かめてもらうか、同じアカウントでサインインし直してもらう
  renewCloud: () => Promise<void>
  // 同期をやめる。同じ所につなぎ直せば、続きから合わせられる
  stopCloud: () => Promise<void>
  // クラウドとのつながりを忘れる。クラウドの内容は残る
  leaveCloud: () => void
  // できなかったときは、その理由を返す
  syncCloud: () => Promise<CloudError | null>
}

export const isCloudActive = ({ cloudLink }: Pick<CloudSlice, 'cloudLink'>): boolean =>
  !!cloudLink?.isActive

// つなぎ直したか、やめたかすると、同じでなくなる
const isSameLink = (a: CloudLink | null, b: CloudLink | null): boolean =>
  a?.id === b?.id && a?.isActive === b?.isActive

// 設定を外した先とのつながりは、使わない
const isAvailable = ({ account: { place } }: CloudLink): boolean =>
  place === 'folder' || (place === 'firebase' ? isFirebaseEnabled : isOneDriveEnabled)

const openSharedFolder = ({ place, id }: CloudAccount): CloudFolder =>
  place === 'firebase'
    ? createFirebaseFolder(id, createStoreOpener(id))
    : createOneDriveFolder(createTokenGetter(id))

const createMemory = <B extends BoardContent>(
  linkId: string,
  readBoard: (text: string) => B
): SyncMemory<B> => ({
  readBase: async () => {
    try {
      const raw = await loadSyncRecord()
      if (!isRecord(raw) || raw.linkId !== linkId || typeof raw.board !== 'string') return null
      return readBoard(raw.board)
    } catch (error) {
      // 控えが無くても、消さずに合わせられる
      console.warn('Failed to read the sync record:', error)
      return null
    }
  },
  writeBase: async (board) => {
    try {
      await waitForSaves()
    } catch {
      throw new CloudError('unsaved')
    }
    await saveSyncRecord({ linkId, board: JSON.stringify(board) }).catch((error: unknown) =>
      console.warn('Failed to write the sync record:', error)
    )
  },
  readRemovedIds,
  forgetRemovedIds,
})

// 控えは、どのタブからも同じものを使う。1つずつ行わないと、互いの控えを古いもので書き換える
const runInTurn = async <T>(task: () => Promise<T>): Promise<T> =>
  'locks' in navigator ? await navigator.locks.request(LOCK_NAME, task) : task()

const toError = (error: unknown): CloudError => {
  if (error instanceof CloudError) return error
  console.error('Failed to sync:', error)
  return new CloudError('failed')
}

export const createCloudSlice: StateCreator<CanvasStore, [], [], CloudSlice> = (set, get) => {
  let running: Promise<CloudError | null> | null = null
  let session: { linkId: string; sync: () => Promise<SyncResult> } | null = null

  // つながりをやめた後に、続きの処理がボードを書き換えないようにする。
  // 別のタブでやめたことも分かるよう、保存した記録を見る
  const isLinked = (id: string) => {
    const link = readCloudLink()
    return link?.id === id && link.isActive
  }

  const createSession = ({ id, account }: CloudLink) => {
    const access: BoardAccess = {
      read: () => (isLinked(id) ? (get().boardAccess?.read() ?? null) : null),
      replace: async (next, copies) => {
        const { boardAccess } = get()
        if (!boardAccess) throw new CloudError('postponed')
        await boardAccess.replace(next, copies)
      },
    }
    if (account.place === 'folder') {
      const { lists, files } = openPickedFolder(account.id)
      const list = createDeviceLists(lists, files)
      const memory = createMemory(id, readDeviceBoard)
      return { linkId: id, sync: createBoardSync({ folder: files, list, access, memory }) }
    }
    const folder = openSharedFolder(account)
    const memory = createMemory(id, readCloudBoard)
    const list = createSharedList(folder)
    return { linkId: id, sync: createBoardSync({ folder, list, access, memory }) }
  }

  const sync = async (link: CloudLink): Promise<SyncResult> => {
    if (getSaveError(get().saveErrors)) throw new CloudError('unsaved')
    // 操作の途中なら、問い合わせる前にやめる
    if (!get().boardAccess?.read()) throw new CloudError('postponed')
    if (session?.linkId !== link.id) session = createSession(link)
    return session.sync()
  }

  const runSync = async (link: CloudLink): Promise<CloudError | null> => {
    let error: CloudError | null = null
    set({ isCloudSyncing: true })
    try {
      const { copyCount } = await runInTurn(() => sync(link))
      if (copyCount > 0) get().showNotice(CLOUD_LABELS.copied)
    } catch (e) {
      error = toError(e)
    }
    set({ isCloudSyncing: false })
    if (!isLinked(link.id)) return error
    // 一部を読み込めなくても、ほかの内容はそろっている
    if (!error || error.kind === 'partial') set({ cloudSyncedAt: Date.now() })
    if (!error) set({ cloudProblem: null })
    // 少し待ってやり直すだけのことは、問題として見せない
    else if (error.kind !== 'postponed') set({ cloudProblem: toCloudProblem(error) })
    return error
  }

  // 選んでいる間に始めた同期が、前のつながりのまま動いていれば、終わるのを待つ
  const syncAnew = async () => {
    await running
    session = null
    void get().syncCloud()
  }

  // 取りやめたら null
  const link = async (account: CloudAccount | null) => {
    if (!account) return
    set({ cloudLink: linkCloud(account), cloudProblem: null, cloudSyncedAt: null })
    // 同期の画面を開いていれば、つながったことはそこで分かる。狭い画面では、知らせが重なる
    if (!get().showCloudDialog) get().showNotice(CLOUD_PLACE_LABELS[account.place].connected)
    await syncAnew()
  }

  // 別のタブで変えた知らせは遅れて届くため、保存してあるものと比べる
  const isLinkKept = (before: CloudLink | null): boolean => {
    get().reloadCloudLink()
    return isSameLink(get().cloudLink, before)
  }

  const linkServer = async (name?: string) => {
    const { cloudLink: before } = get()
    const account = await signInFirebase(name)
    if (!account) return
    // 許可していないアカウントや、準備の足りないサーバーでは、つながったことにしない
    await openSharedFolder(account).prepare()
    // 待っている間に、同期をやめたか、別のタブでつなぎ直していれば、そちらに従う
    if (isLinkKept(before)) await link(account)
    else if (!isCloudActive(get())) await signOutFirebase()
  }

  const allowFolder = async (accountId: string) => {
    if (!(await requestFolderAccess(accountId))) throw new CloudError('expired')
    await syncAnew()
  }

  // 名前を渡すと、そのアカウントでサインインし直してもらう
  const openSignIn = async (name?: string) => {
    // Microsoft の画面へ移るため、描いたものを先に残す
    get().commitEdits()
    get().saveCurrentPage()
    // 保存できていないときは、移る前にブラウザが確かめる（usePageSync の handleLeave）
    await waitForSaves().catch(() => undefined)
    await signIn(name)
  }

  // つなぐための操作を1つずつ行い、できなかったときは理由を残す
  const connect = async (cloudPlace: CloudPlace, task: () => Promise<void>) => {
    if (get().isCloudConnecting) return
    get().reloadCloudLink()
    const { cloudLink: before } = get()
    set({ isCloudConnecting: true, cloudPlace })
    // ほかの先でできなかった理由を残さない
    if (!isCloudActive(get())) set({ cloudProblem: null })
    try {
      await task()
    } catch (e) {
      const cloudProblem = toCloudProblem(toError(e))
      // 待っている間に、同期をやめたか、別のタブでつなぎ直していれば、もう関わりが無い
      if (isLinkKept(before)) set({ cloudProblem })
    } finally {
      set({ isCloudConnecting: false })
    }
  }

  return {
    boardAccess: null,
    setBoardAccess: (boardAccess) => set({ boardAccess }),
    cloudLink: null,
    cloudPlace: 'folder',
    isCloudConnecting: false,
    isCloudSyncing: false,
    cloudProblem: null,
    cloudSyncedAt: null,
    showCloudDialog: false,
    // 狭い画面では、前の知らせが説明に重なるため、開くときに消す
    setShowCloudDialog: (showCloudDialog) => {
      set({ showCloudDialog, ...(showCloudDialog && { notice: null }) })
      if (showCloudDialog && isFirebaseEnabled) prepareFirebaseSignIn()
    },
    startCloud: async () => {
      get().reloadCloudLink()
      if (!isOneDriveEnabled || !isReturningFromSignIn()) return
      set({ isCloudConnecting: true, cloudPlace: 'oneDrive' })
      try {
        const account = await finishSignIn()
        if (account) {
          set({ cloudLink: linkCloud(account), cloudProblem: null })
          get().showNotice(CLOUD_PLACE_LABELS.oneDrive.connected)
        }
      } catch (e) {
        set({ cloudProblem: toCloudProblem(toError(e)), showCloudDialog: true })
      } finally {
        set({ isCloudConnecting: false })
      }
    },
    reloadCloudLink: () => {
      const saved = readCloudLink()
      const cloudLink = saved && isAvailable(saved) ? saved : null
      const { cloudLink: current } = get()
      if (isSameLink(cloudLink, current)) return
      set({ cloudLink, cloudProblem: null, cloudSyncedAt: null })
      if (cloudLink) set({ cloudPlace: cloudLink.account.place })
    },
    connectCloud: (place) => {
      const { cloudLink } = get()
      const name = cloudLink?.isActive ? cloudLink.account.name : undefined
      const tasks: Record<CloudPlace, () => Promise<void>> = {
        folder: async () => link(await pickFolder()),
        // 前のアカウントで断られたときのために、選び直してもらう
        firebase: () => linkServer(),
        oneDrive: () => openSignIn(name),
      }
      return connect(place, tasks[place])
    },
    renewCloud: async () => {
      const { cloudLink } = get()
      if (!cloudLink) return
      const { place, id, name } = cloudLink.account
      const tasks: Record<CloudPlace, () => Promise<void>> = {
        folder: () => allowFolder(id),
        firebase: () => linkServer(name),
        oneDrive: () => openSignIn(name),
      }
      await connect(place, tasks[place])
    },
    stopCloud: async () => {
      const { cloudLink } = get()
      if (!cloudLink) return
      pauseCloudLink()
      get().reloadCloudLink()
      const { place, id } = cloudLink.account
      if (place === 'folder') return
      try {
        await (place === 'firebase' ? signOutFirebase() : signOut(id))
      } catch (e) {
        toError(e)
      }
    },
    leaveCloud: () => {
      forgetCloudLink()
      get().reloadCloudLink()
    },
    syncCloud: () => {
      const { cloudLink } = get()
      if (!cloudLink?.isActive) return Promise.resolve(null)
      running ??= runSync(cloudLink).finally(() => {
        running = null
      })
      return running
    },
  }
}
