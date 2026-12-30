import { readJson, removeItem, writeJson } from '../dom/safeStorage'
import { isRecord } from '../editor/rawValue'
import { CloudError } from './cloudError'
import type { CloudAccount, CloudPlace } from './cloudTypes'

// このブラウザのボードが、どのクラウド（アカウントかフォルダ）とつながっているか。
// ほかのタブも読むため、localStorage に置く

export const CLOUD_LINK_KEY = 'twb-cloud'
const REMOVED_KEY = 'twb-cloud-removed'
const PLACES: CloudPlace[] = ['firebase', 'oneDrive', 'folder']

export interface CloudLink {
  // つなぎ直すたびに変わる。前にそろえたときの控え（SyncMemory）が、いまのつながりのものかを確かめる
  id: string
  account: CloudAccount
  // 同期をやめると false。同じ所につなぎ直せば、控えの続きから合わせられる
  isActive: boolean
}

export const readCloudLink = (): CloudLink | null => {
  const raw = readJson(CLOUD_LINK_KEY)
  if (!isRecord(raw) || typeof raw.id !== 'string' || !isRecord(raw.account)) return null
  const { id, name, place: savedPlace } = raw.account
  // 以前の版では、OneDrive だけだった
  const place = PLACES.find((known) => known === savedPlace) ?? 'oneDrive'
  if (typeof id !== 'string' || typeof name !== 'string') return null
  return { id: raw.id, account: { place, id, name }, isActive: raw.isActive === true }
}

// 保存できなければ、つながったことにしない（同期のたびに、保存した記録を見るため）
const writeCloudLink = (link: CloudLink): CloudLink => {
  if (writeJson(CLOUD_LINK_KEY, link)) throw new CloudError('unsaved')
  return link
}

// 別の所なら、これまでの控えは使わない
export const linkCloud = (account: CloudAccount): CloudLink => {
  const link = readCloudLink()
  const isSame = link?.account.place === account.place && link.account.id === account.id
  if (isSame) return writeCloudLink({ ...link, account, isActive: true })
  const next = writeCloudLink({ id: crypto.randomUUID(), account, isActive: true })
  clearRemovedIds()
  return next
}

// つながりを忘れる。手元を空にする前に呼ばないと、消したものとしてクラウドからも消してしまう
export const forgetCloudLink = (): void => {
  removeItem(CLOUD_LINK_KEY)
  clearRemovedIds()
}

export const pauseCloudLink = (): void => {
  const link = readCloudLink()
  if (!link) return
  try {
    writeCloudLink({ ...link, isActive: false })
  } catch {
    // 止めたことを書けないときも、同期は必ず止める
    forgetCloudLink()
  }
}

// --- 手元で消したもの ---

// localStorage に書けなかった分。次に書けるまで、この画面で覚えておく
let unsavedRemovedIds: ReadonlySet<string> = new Set()

const clearRemovedIds = (): void => {
  unsavedRemovedIds = new Set()
  removeItem(REMOVED_KEY)
}

export const readRemovedIds = (): Set<string> => {
  const raw = readJson(REMOVED_KEY)
  const saved = Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : []
  return new Set([...saved, ...unsavedRemovedIds])
}

const writeRemovedIds = (ids: ReadonlySet<string>): void => {
  if (ids.size === 0) return clearRemovedIds()
  unsavedRemovedIds = writeJson(REMOVED_KEY, [...ids]) ? ids : new Set()
}

export const forgetRemovedIds = (ids: ReadonlySet<string>): void => {
  const current = readRemovedIds()
  if (![...ids].some((id) => current.has(id))) return
  writeRemovedIds(new Set([...current].filter((id) => !ids.has(id))))
}

interface Item {
  id: string
}

// 利用者がページや部品を消したことを覚える。取り消しで戻したものは、消していないことにする
export const trackRemovals = (before: Item[], after: Item[]): void => {
  const isIn = (items: Item[], id: string) => items.some((item) => item.id === id)
  const removed = before.filter(({ id }) => !isIn(after, id))
  const added = after.filter(({ id }) => !isIn(before, id))
  if ((removed.length === 0 && added.length === 0) || !readCloudLink()) return
  const ids = readRemovedIds()
  removed.forEach(({ id }) => ids.add(id))
  added.forEach(({ id }) => ids.delete(id))
  writeRemovedIds(ids)
}
