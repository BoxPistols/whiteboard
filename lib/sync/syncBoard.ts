import { cleanUpFolder } from './cleanUp'
import { BOARD_FILE, createCloudBoard, isDescendant, readCloudBoard } from './cloudBoard'
import { CloudError, isCloudError } from './cloudError'
import type { CloudBoard, CloudFolder } from './cloudTypes'
import { createPull, type PullResult } from './pullBoard'
import { createPush } from './pushBoard'
import type { BoardAccess, RemoteBoard, SyncMemory } from './syncTypes'

// ほかの端末と続けて重なったときに、合わせ直す回数
const MAX_ATTEMPTS = 5
const CLEAN_UP_INTERVAL_MS = 60 * 60 * 1000

export type SyncResult = Pick<PullResult, 'copyCount'>

// 手元のボードとクラウドを合わせる。先にクラウドの変更を取り込み、それから手元の変更を送る
export const createBoardSync = (
  folder: CloudFolder,
  access: BoardAccess,
  memory: SyncMemory
): (() => Promise<SyncResult>) => {
  const pull = createPull(folder, access, memory)
  const push = createPush(folder, access, memory)
  // 最後に見た一覧。tag が同じ間は、読み直さない
  let seen: RemoteBoard | null = null
  let cleanedAt = 0

  const openRemote = async (): Promise<RemoteBoard> => {
    const item = await folder.open(BOARD_FILE)
    if (!item) return { board: createCloudBoard(), tag: null }
    if (seen?.tag === item.tag) return seen
    return { board: readCloudBoard(await item.readText()), tag: item.tag }
  }

  const openBase = async ({ board, tag }: RemoteBoard): Promise<CloudBoard | null> => {
    const base = await memory.readBase()
    return base && tag !== null && isDescendant(board, base) ? base : null
  }

  const cleanUp = async (current: RemoteBoard & { tag: string }) => {
    if (Date.now() - cleanedAt < CLEAN_UP_INTERVAL_MS) return
    cleanedAt = Date.now()
    try {
      await cleanUpFolder(folder, current)
    } catch (error) {
      // 残っていても困らないため、次の機会にやり直す
      console.warn('Failed to remove unused files:', error)
    }
  }

  return async () => {
    let copyCount = 0
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      try {
        const remote = await openRemote()
        seen = remote
        if (remote.tag === null) await folder.prepare()
        const base = await openBase(remote)
        const pulled = await pull(remote, base)
        copyCount += pulled.copyCount
        const pushed = await push(remote, base, pulled.skippedIds)
        seen = pushed
        await cleanUp(pushed)
        if (pulled.skippedIds.size > 0) throw new CloudError('partial')
        return { copyCount }
      } catch (error) {
        if (!isCloudError(error, 'changed')) throw error
      }
    }
    throw new CloudError('postponed')
  }
}
