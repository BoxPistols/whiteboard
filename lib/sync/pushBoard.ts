import type { ComponentDefinition } from '../components/componentTypes'
import { isUntouchedPage } from '../editor/pageList'
import type { Page } from '../storeHelpers'
import { BOARD_FILE, filesOf, imagesOf, nextCloudBoard } from './cloudBoard'
import { CloudError } from './cloudError'
import type { CloudBoard, CloudComponent, CloudFile, CloudFolder, CloudPage } from './cloudTypes'
import { writeContent, type ContentKind } from './contentFiles'
import { toStableText } from './hash'
import { componentRev } from './mergeBoard'
import { mergeLists } from './mergeLists'
import type { BoardAccess, RemoteBoard, SyncMemory } from './syncTypes'

// 手元の変更をクラウドに送る。クラウドの変更を取り込んだ後に呼ぶ

// 送ったファイルを、一覧に載せてよい時間。載せないまま残すと、ほかの端末が片付ける（UNUSED_LIFETIME_MS）。
// 遅い回線でも一度に送り終えられるよう、それより少しだけ短くする
const UPLOAD_LIFETIME_MS = 45 * 60 * 1000
// 1ページごとに、一覧に残す前の版の数
const MAX_PAST = 10

interface Upload {
  file: CloudFile
  // このときに一緒に置いた写真
  added: string[]
  // 送り始めた時刻
  at: number
}

type Send = (kind: ContentKind, id: string, rev: string, content: unknown) => Promise<CloudFile>

const createPageEntry = async (
  { id, name, notes, rev = '', canvasData, layers }: Page,
  known: CloudPage | undefined,
  send: Send
): Promise<CloudPage> => {
  const meta = { id, name, ...(notes && { notes }), rev }
  if (known?.rev === rev) {
    const { file, images, past } = known
    return { ...meta, past, file, images }
  }
  const past = known ? [known.rev, ...known.past].slice(0, MAX_PAST) : []
  return { ...meta, past, ...(await send('page', id, rev, { canvasData, layers })) }
}

const createComponentEntry = async (
  component: ComponentDefinition,
  known: CloudComponent | undefined,
  send: Send
): Promise<CloudComponent> => {
  const { id, name, version } = component
  const rev = componentRev(component)
  if (known?.rev === rev) return { ...known, name }
  return { id, name, rev, version, ...(await send('component', id, rev, component)) }
}

interface Lists<M, C> {
  mine: M[]
  theirs: C[]
  removedIds: ReadonlySet<string>
  skippedIds: ReadonlySet<string>
}

const createEntries = async <M extends { id: string }, C extends { id: string }>(
  { mine, theirs, removedIds, skippedIds }: Lists<M, C>,
  create: (item: M, known: C | undefined) => Promise<C>
): Promise<C[]> => {
  const entries: C[] = []
  for (const item of mine) {
    const known = theirs.find(({ id }) => id === item.id)
    // 取り込めなかったものは、手元に残っている古い内容で上書きしない
    entries.push(known && skippedIds.has(item.id) ? known : await create(item, known))
  }
  // 手元に無くても、消した覚えが無ければ、クラウドには残す。取り込めなかったものは、消した後に
  // ほかの端末が変えたもののため、消した覚えがあっても残す
  return mergeLists<C, C, C>(
    { mine: entries, base: theirs, theirs },
    {
      removedIds: new Set([...removedIds].filter((id) => !skippedIds.has(id))),
      isKept: () => false,
      isKeptInCloud: () => true,
      merge: (entry, _base, known) => (entry ? [entry] : known ? [known] : []),
    }
  )
}

// 手元とそろったものだけを、次に比べるもとにする。そろっていないものは、前のままにして読み直す
const pickSettled = <C extends { id: string }>(
  entries: C[],
  before: C[],
  isSettled: (id: string) => boolean
): C[] =>
  entries.flatMap(
    (entry) => (isSettled(entry.id) ? entry : before.find(({ id }) => id === entry.id)) ?? []
  )

export const createPush = (folder: CloudFolder, access: BoardAccess, memory: SyncMemory) => {
  // 送ったファイル。中身の版ごと。ほかの端末と重なって合わせ直すときに、送り直さずに使う
  const uploads = new Map<string, Upload>()

  const isExpired = ({ at }: Upload) => Date.now() - at >= UPLOAD_LIFETIME_MS

  // images は、いまの一覧で使われていて、必ず置いてある写真
  const createSend =
    (images: Set<string>): Send =>
    async (kind, id, rev, content) => {
      const key = `${id} ${rev}`
      const sent = uploads.get(key)
      const isUsable =
        sent &&
        !isExpired(sent) &&
        sent.file.images.every((name) => images.has(name) || sent.added.includes(name))
      if (isUsable) return sent.file
      const before = new Set(images)
      const at = Date.now()
      const file = await writeContent(folder, kind, content, images)
      const added = file.images.filter((name) => !before.has(name))
      uploads.set(key, { file, added, at })
      return file
    }

  return async (
    { board: remote, tag }: RemoteBoard,
    base: CloudBoard | null,
    skippedIds: ReadonlySet<string>
  ): Promise<RemoteBoard & { tag: string }> => {
    const local = access.read()
    if (!local) throw new CloudError('postponed')
    const pages = local.pages.filter((page) => !isUntouchedPage(page))
    // 取り込みを終えた後に、以前の版のタブから加わったもの。次に合わせるときに版を付けて送る
    if (pages.some(({ rev }) => !rev)) throw new CloudError('postponed')
    const removedIds = memory.readRemovedIds()
    const rules = { removedIds, skippedIds }
    const send = createSend(imagesOf(remote))
    const content = {
      pages: await createEntries({ mine: pages, theirs: remote.pages, ...rules }, (page, known) =>
        createPageEntry(page, known, send)
      ),
      components: await createEntries(
        { mine: local.components, theirs: remote.components, ...rules },
        (component, known) => createComponentEntry(component, known, send)
      ),
      tokens: local.tokens,
    }

    const before = { pages: remote.pages, components: remote.components, tokens: remote.tokens }
    const isCurrent = tag !== null && toStableText(content) === toStableText(before)
    const board = isCurrent ? remote : nextCloudBoard(remote, content)
    // 端末が眠るなどして送り終えるまでに長くかかると、先に送った分は、片付けられていることがある。
    // 送り直してから載せる。いまの一覧にもう載っているものは、片付けられない
    const checkUploads = () => {
      const listed = filesOf(remote)
      const files = filesOf(board)
      const isLate = (sent: Upload) =>
        files.has(sent.file.file) && !listed.has(sent.file.file) && isExpired(sent)
      if ([...uploads.values()].some(isLate)) throw new CloudError('changed')
    }
    const nextTag = isCurrent
      ? tag
      : await folder.write(BOARD_FILE, JSON.stringify(board), tag, checkUploads)
    uploads.clear()

    const ids = new Set([...pages, ...local.components].map(({ id }) => id))
    const isSettled = (id: string) => ids.has(id) && !skippedIds.has(id)
    const nextBase = {
      ...board,
      pages: pickSettled(board.pages, base?.pages ?? [], isSettled),
      components: pickSettled(board.components, base?.components ?? [], isSettled),
    }
    if (toStableText(base) !== toStableText(nextBase)) await memory.writeBase(nextBase)
    memory.forgetRemovedIds(removedIds)
    return { board, tag: nextTag }
  }
}
