import type { StateCreator } from 'zustand'
import { isRecord } from '../editor/rawValue'
import { CLOUD_LABELS } from '../editor/labels'
import { loadSyncRecord, saveSyncRecord, waitForSaves } from '../storage'
import type { CanvasStore } from '../store'
import { readCloudBoard } from '../sync/cloudBoard'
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
import {
  createTokenGetter,
  finishSignIn,
  isOneDriveEnabled,
  isReturningFromSignIn,
  signIn,
  signOut,
} from '../sync/oneDriveAccount'
import { createOneDriveFolder } from '../sync/oneDriveFolder'
import { createBoardSync, type SyncResult } from '../sync/syncBoard'
import type { BoardAccess, SyncMemory } from '../sync/syncTypes'
import { getSaveError } from './pagesSlice'

const LOCK_NAME = 'twb-cloud'

export interface CloudSlice {
  // 開いているボードを読み書きする口。ボードを開いていなければ null
  boardAccess: BoardAccess | null
  setBoardAccess: (access: BoardAccess | null) => void
  cloudLink: CloudLink | null
  isCloudSigningIn: boolean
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
  signInToCloud: () => Promise<void>
  signOutOfCloud: () => Promise<void>
  // クラウドとのつながりを忘れる。クラウドの内容は残る
  leaveCloud: () => void
  // できなかったときは、その理由を返す
  syncCloud: () => Promise<CloudError | null>
}

export const isCloudActive = ({ cloudLink }: Pick<CloudSlice, 'cloudLink'>): boolean =>
  !!cloudLink?.isActive

const createMemory = (linkId: string): SyncMemory => ({
  readBase: async () => {
    try {
      const raw = await loadSyncRecord()
      if (!isRecord(raw) || raw.linkId !== linkId || typeof raw.board !== 'string') return null
      return readCloudBoard(raw.board)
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
    const folder = createOneDriveFolder(createTokenGetter(account.id))
    return { linkId: id, sync: createBoardSync(folder, access, createMemory(id)) }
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
    if (!error) set({ cloudProblem: null, cloudSyncedAt: Date.now() })
    // 少し待ってやり直すだけのことは、問題として見せない
    else if (error.kind !== 'postponed') set({ cloudProblem: toCloudProblem(error) })
    return error
  }

  return {
    boardAccess: null,
    setBoardAccess: (boardAccess) => set({ boardAccess }),
    cloudLink: null,
    isCloudSigningIn: false,
    isCloudSyncing: false,
    cloudProblem: null,
    cloudSyncedAt: null,
    showCloudDialog: false,
    // 狭い画面では、前の知らせが説明に重なるため、開くときに消す
    setShowCloudDialog: (showCloudDialog) =>
      set({ showCloudDialog, ...(showCloudDialog && { notice: null }) }),
    startCloud: async () => {
      if (!isOneDriveEnabled) return
      get().reloadCloudLink()
      if (!isReturningFromSignIn()) return
      set({ isCloudSigningIn: true })
      try {
        const account = await finishSignIn()
        if (account) {
          set({ cloudLink: linkCloud(account), cloudProblem: null })
          get().showNotice(CLOUD_LABELS.signedIn)
        }
      } catch (e) {
        set({ cloudProblem: toCloudProblem(toError(e)), showCloudDialog: true })
      } finally {
        set({ isCloudSigningIn: false })
      }
    },
    reloadCloudLink: () => {
      const cloudLink = readCloudLink()
      const { cloudLink: current } = get()
      if (cloudLink?.id === current?.id && cloudLink?.isActive === current?.isActive) return
      set({ cloudLink, cloudProblem: null, cloudSyncedAt: null })
    },
    signInToCloud: async () => {
      if (get().isCloudSigningIn) return
      set({ isCloudSigningIn: true, cloudProblem: null })
      // Microsoft の画面へ移るため、描いたものを先に残す
      get().commitEdits()
      get().saveCurrentPage()
      try {
        // 保存できていないときは、移る前にブラウザが確かめる（usePageSync の handleLeave）
        await waitForSaves().catch(() => undefined)
        const { cloudLink } = get()
        await signIn(cloudLink?.isActive ? cloudLink.account.name : undefined)
      } catch (e) {
        set({ cloudProblem: toCloudProblem(toError(e)) })
      } finally {
        set({ isCloudSigningIn: false })
      }
    },
    signOutOfCloud: async () => {
      const { cloudLink } = get()
      if (!cloudLink) return
      pauseCloudLink()
      get().reloadCloudLink()
      try {
        await signOut(cloudLink.account.id)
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
