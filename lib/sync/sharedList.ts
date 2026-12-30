import { cleanUpFolder } from './cleanUp'
import {
  BOARD_FILE,
  createCloudBoard,
  isDescendant,
  nextCloudBoard,
  readCloudBoard,
} from './cloudBoard'
import type { CloudBoard, CloudFolder } from './cloudTypes'
import { toStableText } from './hash'
import type { BoardList } from './syncTypes'

const CLEAN_UP_INTERVAL_MS = 60 * 60 * 1000

interface PlacedBoard {
  board: CloudBoard
  // まだ無ければ null
  tag: string | null
}

// どの端末も、同じ1つの一覧を書き換える（Firebase と OneDrive）。読んだときから変わっていないときだけ書く
export const createSharedList = (folder: CloudFolder): BoardList<CloudBoard> => {
  // 最後に見た一覧。tag が同じ間は、読み直さない
  let seen: PlacedBoard | null = null
  let cleanedAt = 0

  const read = async (): Promise<PlacedBoard> => {
    const item = await folder.open(BOARD_FILE)
    if (!item) return { board: createCloudBoard(), tag: null }
    if (seen?.tag === item.tag) return seen
    return { board: readCloudBoard(await item.readText()), tag: item.tag }
  }

  return {
    open: async (known) => {
      let current = await read()
      seen = current
      const { board, tag } = current
      if (tag === null) await folder.prepare()
      return {
        board,
        base: known && tag !== null && isDescendant(board, known) ? known : null,
        isCurrent: async () => ((await folder.open(BOARD_FILE))?.tag ?? null) === tag,
        write: async (content, beforeSend) => {
          const { pages, components, tokens } = board
          const isSame =
            toStableText(content) === toStableText({ pages, components, tokens }) && tag !== null
          if (isSame) return board
          const next = nextCloudBoard(board, content)
          current = {
            board: next,
            tag: await folder.write(BOARD_FILE, JSON.stringify(next), tag, beforeSend),
          }
          seen = current
          return next
        },
        cleanUp: async () => {
          if (current.tag === null || Date.now() - cleanedAt < CLEAN_UP_INTERVAL_MS) return
          cleanedAt = Date.now()
          await cleanUpFolder(folder, { board: current.board, tag: current.tag })
        },
      }
    },
  }
}
