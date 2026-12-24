import { BOARD_FILE, filesOf } from './cloudBoard'
import { isCloudError } from './cloudError'
import type { CloudBoard, CloudFolder } from './cloudTypes'
import { CONTENT_FILE, forEachParallel } from './contentFiles'

// どこからも使われなくなったファイルを消す

// 置いたばかりのファイルは、ほかの端末が、これから一覧に載せるところかもしれない
export const UNUSED_LIFETIME_MS = 60 * 60 * 1000
// 長く残っていた分を、一度に消しきろうとして時間をかけない
const MAX_COUNT = 50

// board は、いま tag の内容として置いてある一覧。変わっていたら何もしない
export const cleanUpFolder = async (
  folder: CloudFolder,
  { board, tag }: { board: CloudBoard; tag: string }
): Promise<void> => {
  const items = await folder.list()
  const current = items.find(({ name }) => name === BOARD_FILE)
  if (current?.tag !== tag) return
  const used = filesOf(board)
  // 端末の時計はずれていることがあるため、クラウドの時刻どうしで比べる
  const now = Math.max(...items.map(({ modifiedAt }) => modifiedAt))
  const unused = items.filter(
    ({ name, modifiedAt }) =>
      CONTENT_FILE.test(name) && !used.has(name) && now - modifiedAt > UNUSED_LIFETIME_MS
  )
  await forEachParallel(unused.slice(0, MAX_COUNT), async ({ name, tag: itemTag }) => {
    try {
      await folder.remove(name, itemTag)
    } catch (error) {
      // ほかの端末が先に消したか、もう一度使うために置き直している
      if (!isCloudError(error, 'missing') && !isCloudError(error, 'changed')) throw error
    }
  })
}
