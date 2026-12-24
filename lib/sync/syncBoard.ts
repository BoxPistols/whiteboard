import { CloudError, isCloudError } from './cloudError'
import type { BoardContent, CloudFolder } from './cloudTypes'
import { createPull, type PullResult } from './pullBoard'
import { createPush } from './pushBoard'
import type { BoardAccess, BoardList, OpenedBoard, SyncMemory } from './syncTypes'

// ほかの端末と続けて重なったときに、合わせ直す回数
const MAX_ATTEMPTS = 5

export type SyncResult = Pick<PullResult, 'copyCount'>

interface SyncSource<B extends BoardContent> {
  // 中身のファイルを置く所
  folder: CloudFolder
  list: BoardList<B>
  access: BoardAccess
  memory: SyncMemory<B>
}

// 手元のボードとクラウドを合わせる。先にクラウドの変更を取り込み、それから手元の変更を送る
export const createBoardSync = <B extends BoardContent>({
  folder,
  list,
  access,
  memory,
}: SyncSource<B>): (() => Promise<SyncResult>) => {
  const pull = createPull(folder, access, memory)
  const push = createPush(folder, access, memory)

  const cleanUp = async (opened: OpenedBoard<B>) => {
    const local = access.read()
    if (!local) return
    try {
      await opened.cleanUp(local)
    } catch (error) {
      // 残っていても困らないため、次の機会にやり直す
      console.warn('Failed to remove unused files:', error)
    }
  }

  const syncWith = async (opened: OpenedBoard<B>): Promise<PullResult> => {
    const pulled = await pull(opened)
    await push(opened, pulled.skippedIds)
    return pulled
  }

  return async () => {
    let copyCount = 0
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      try {
        const own = await list.openOwn?.(await memory.readBase())
        if (own) copyCount += (await syncWith(own)).copyCount
        const opened = await list.open(await memory.readBase())
        const pulled = await syncWith(opened)
        copyCount += pulled.copyCount
        await cleanUp(opened)
        if (pulled.skippedIds.size > 0 || opened.isPartial) throw new CloudError('partial')
        return { copyCount }
      } catch (error) {
        if (!isCloudError(error, 'changed')) throw error
      }
    }
    throw new CloudError('postponed')
  }
}
