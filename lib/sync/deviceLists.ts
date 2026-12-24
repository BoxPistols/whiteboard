import { findUnused, removeItems, UNUSED_LIFETIME_MS } from './cleanUp'
import { filesOf } from './cloudBoard'
import { CloudError, isCloudError } from './cloudError'
import { forEachParallel } from './contentFiles'
import type { CloudFile, CloudFolder } from './cloudTypes'
import {
  findNewEntries,
  isCovering,
  nextDeviceBoard,
  readDeviceBoard,
  type DeviceBoard,
} from './deviceBoard'
import { toStableText } from './hash'
import { joinBoards } from './joinBoards'
import { restoreFiles } from './restoreFiles'
import type { BoardList, OpenedBoard } from './syncTypes'

// 同期フォルダに、端末ごとの一覧を置く。自分の一覧だけを書き、ほかの端末の一覧は読むだけにする

// 同期アプリが重複を避けて付けた名前（「… 2.json」など）のものは読まない
export const LIST_FILE = /^board-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.json$/
const CLEAN_UP_INTERVAL_MS = 10 * 60 * 1000
// 長く使っていない端末の一覧や、ほかの端末が置いたファイルを、残しておく時間
const IDLE_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000

const fileOf = (device: string): string => `board-${device}.json`

// 書くたびに変わる rev のほかが同じか
const isSameBoard = (a: DeviceBoard, b: DeviceBoard): boolean =>
  toStableText({ ...a, rev: '' }) === toStableText({ ...b, rev: '' })

interface PlacedBoard {
  board: DeviceBoard
  tag: string
}

interface Placed {
  boards: Map<string, PlacedBoard>
  // 内容が壊れている一覧と、開けなかった一覧の名前
  brokenNames: Set<string>
  closedNames: Set<string>
}

const createPlaced = (): Placed => ({
  boards: new Map(),
  brokenNames: new Set(),
  closedNames: new Set(),
})

const isUnread = ({ brokenNames, closedNames }: Placed): boolean =>
  brokenNames.size + closedNames.size > 0

interface Identity {
  device: string
  // この端末の一覧。まだ無ければ null
  own: DeviceBoard | null
}

// lists は一覧を、files は中身のファイルを置く所
export const createDeviceLists = (
  lists: CloudFolder,
  files: CloudFolder
): BoardList<DeviceBoard> => {
  // 読んだ一覧。tag が同じ間は、読み直さない
  let placed = createPlaced()
  // この画面で最後に書いた一覧
  let written: DeviceBoard | null = null
  let cleanedAt = 0
  // 前の片付けのときに、使われていなかったファイル
  let unusedNames: ReadonlySet<string> = new Set()

  const readAll = async (): Promise<Placed> => {
    const next = createPlaced()
    for (const { name, tag } of await lists.list()) {
      if (!LIST_FILE.test(name)) continue
      const known = placed.boards.get(name)
      if (known?.tag === tag) {
        next.boards.set(name, known)
        continue
      }
      const item = await lists.open(name)
      if (!item) continue
      try {
        next.boards.set(name, { board: readDeviceBoard(await item.readText()), tag: item.tag })
      } catch (error) {
        if (isCloudError(error, 'failed')) next.brokenNames.add(name)
        else if (isCloudError(error, 'missing')) next.closedNames.add(name)
        else throw error
      }
    }
    placed = next
    return next
  }

  const tagOf = ({ boards }: Placed): string =>
    [...boards]
      .map(([name, { tag }]) => `${name} ${tag}`)
      .sort()
      .join()

  // 書いた覚えのある一覧が見つからなければ、別の端末として始め直す。長く使わずに片付けられた後や、
  // パソコンの引っ越しなどで控えごと写したときに、前と同じ印をもう一度使うと、新しい変更が古いものに見える
  const identify = ({ boards, closedNames }: Placed, known: DeviceBoard | null): Identity => {
    const device = known?.device ?? written?.device
    // 使用中などで開けないだけなら、後でやり直す
    if (device && closedNames.has(fileOf(device))) throw new CloudError('failed')
    const own = device && boards.get(fileOf(device))?.board
    return own && [known?.rev, written?.rev].includes(own.rev)
      ? { device: own.device, own }
      : { device: crypto.randomUUID(), own: null }
  }

  // arrivedNames は、届いていることを確かめたファイル
  const hasFiles = async (entries: CloudFile[], arrivedNames: Set<string>): Promise<boolean> => {
    const names = entries.flatMap(({ file, images }) => [file, ...images])
    const added = [...new Set(names)].filter((name) => !arrivedNames.has(name))
    await forEachParallel(added, async (name) => {
      if (await files.open(name)) arrivedNames.add(name)
    })
    return added.every((name) => arrivedNames.has(name))
  }

  // 一覧が、中身のファイルより先に届くことがある。そろうまでは、一覧も届いていないものとする。
  // 先に取り込むと、中身が届かないまま消えたとき、読めないページが一覧に残り続ける
  // known は、中身が手元にある一覧
  const findArrived = async (
    boards: DeviceBoard[],
    known: DeviceBoard[]
  ): Promise<DeviceBoard[]> => {
    const arrived = [...known]
    // 後で無くなることがあるため、次に合わせるときは確かめ直す
    const arrivedNames = new Set<string>()
    let waiting = boards
    for (let count = -1; count !== waiting.length; ) {
      count = waiting.length
      const rest: DeviceBoard[] = []
      for (const board of waiting) {
        const isArrived = await hasFiles(findNewEntries(board, arrived), arrivedNames)
        ;(isArrived ? arrived : rest).push(board)
      }
      waiting = rest
    }
    return arrived
  }

  const cleanUpFiles = async (
    current: DeviceBoard,
    others: DeviceBoard[],
    local: Parameters<typeof restoreFiles>[3]
  ) => {
    const items = await files.list()
    await restoreFiles(files, new Set(items.map(({ name }) => name)), current, local)
    const used = new Set([current, ...others].flatMap((board) => [...filesOf(board)]))
    // ほかの端末が置いたものは、それを使う一覧が、まだ届いていないことがある
    const unused = findUnused(items, used, (name) =>
      name.includes(current.device) ? UNUSED_LIFETIME_MS : IDLE_LIFETIME_MS
    )
    // 前の片付けのときから使われていないものだけを消す
    await removeItems(
      files,
      unused.filter(({ name }) => unusedNames.has(name))
    )
    unusedNames = new Set(unused.map(({ name }) => name))
  }

  // 変更はすべて取り込んであるため、消しても失われない
  const cleanUpLists = async (current: DeviceBoard) => {
    const items = await lists.list()
    // 端末の時計はずれていることがあるため、ファイルの時刻どうしで比べる
    const now = Math.max(...items.map(({ modifiedAt }) => modifiedAt))
    const idle = items.filter(({ name, tag, modifiedAt }) => {
      const other = placed.boards.get(name)
      // 読んだ後に届いた一覧は、まだ取り込んでいない
      if (other?.tag !== tag || other.board.device === current.device) return false
      return now - modifiedAt > IDLE_LIFETIME_MS && isCovering(current.seen, other.board.seen)
    })
    await removeItems(lists, idle)
  }

  const createOpened = (
    { device, own }: Identity,
    known: DeviceBoard | null,
    boards: DeviceBoard[]
  ): Omit<OpenedBoard<DeviceBoard>, 'cleanUp' | 'isCurrent'> => {
    const board = joinBoards(device, boards)
    return {
      board,
      fileMark: device,
      base: known,
      write: async (content, beforeSend) => {
        const next = nextDeviceBoard(board, content)
        if (own && isSameBoard(own, next)) return own
        const name = fileOf(device)
        const tag = await lists.write(name, JSON.stringify(next), undefined, beforeSend)
        placed.boards.set(name, { board: next, tag })
        written = next
        return next
      },
    }
  }

  return {
    openOwn: async (known) => {
      const identity = identify(await readAll(), known)
      // 前にそろえた内容が分からないときは、ほかの端末の内容と見比べてから加える
      if (!known || !identity.own || identity.own.rev !== known.rev) return null
      return {
        ...createOpened(identity, known, [identity.own]),
        isCurrent: async () => true,
        cleanUp: async () => undefined,
      }
    },
    open: async (known) => {
      const all = await readAll()
      const tag = tagOf(all)
      const identity = identify(all, known)
      const others = [...all.boards.values()]
        .map(({ board }) => board)
        .filter(({ device }) => device !== identity.device)
        .sort((a, b) => (a.device < b.device ? -1 : 1))
      const { own } = identity
      const isAfterOwn = !!known && own?.rev === known.rev
      // 自分の一覧が前にそろえたときのものでなければ、控えも一緒に合わせる。控えの内容を、この端末で
      // 新しく加えたものとして書くと、ほかの端末が消したページが戻る
      const mine = [own, isAfterOwn ? null : known].flatMap((board) => board ?? [])
      const arrived = await findArrived(others, mine)
      return {
        ...createOpened(identity, known, arrived),
        isPartial: isUnread(all) || others.some((board) => !arrived.includes(board)),
        isAfterOwn,
        isCurrent: async () => tagOf(await readAll()) === tag,
        cleanUp: async (local) => {
          const current = placed.boards.get(fileOf(identity.device))?.board
          const isDue = Date.now() - cleanedAt >= CLEAN_UP_INTERVAL_MS
          // 読めない一覧が使っているファイルは分からないため、片付けない
          if (!current || !isDue || isUnread(all)) return
          cleanedAt = Date.now()
          await cleanUpFiles(current, others, local)
          await cleanUpLists(current)
        },
      }
    },
  }
}
