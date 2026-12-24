import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOUD_LABELS, NOTICE_LABELS } from '@/lib/editor/labels'
import { createDefaultPages } from '@/lib/editor/pageList'
import { saveSyncRecord, waitForSaves } from '@/lib/storage'
import { useCanvasStore } from '@/lib/store'
import { CloudError } from '@/lib/sync/cloudError'
import { readCloudLink, readRemovedIds, trackRemovals } from '@/lib/sync/cloudLink'
import type { BoardAccess } from '@/lib/sync/syncTypes'
import { createEmptyTokensData } from '@/lib/tokens/tokenConstants'
import { canvasOf, Device, MemoryFolder } from '@/tests/cloudDevices'

const cloud = vi.hoisted(() => ({
  folder: null as unknown,
  record: undefined as unknown,
}))
const account = vi.hoisted(() => ({
  isOneDriveEnabled: true,
  isReturningFromSignIn: vi.fn(() => true),
  finishSignIn: vi.fn(),
  signIn: vi.fn(() => Promise.resolve()),
  signOut: vi.fn(() => Promise.resolve()),
  createTokenGetter: vi.fn(),
}))
vi.mock('@/lib/sync/oneDriveAccount', () => account)
vi.mock('@/lib/sync/oneDriveFolder', () => ({ createOneDriveFolder: () => cloud.folder }))
vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  onSaveStatusChange: vi.fn(),
  waitForSaves: vi.fn(),
  loadSyncRecord: vi.fn(async () => cloud.record),
  saveSyncRecord: vi.fn(async (record: unknown) => {
    cloud.record = record
  }),
}))

const TARO = { id: 'taro', name: 'taro@example.com' }
const store = () => useCanvasStore.getState()

let folder: MemoryFolder
let tablet: Device

const access: BoardAccess = {
  read: () => ({
    pages: store().pages,
    components: store().components,
    tokens: store().tokensData,
  }),
  replace: async ({ pages, components, tokens }) =>
    useCanvasStore.setState({ pages, components, tokensData: tokens }),
}
const drawOn = (text: string) =>
  store().updatePageData(store().pages[0].id, canvasOf(text), [], crypto.randomUUID())
const signInAs = async (user: typeof TARO) => {
  account.finishSignIn.mockResolvedValueOnce(user)
  await store().startCloud()
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(waitForSaves).mockResolvedValue(undefined)
  folder = new MemoryFolder()
  cloud.folder = folder
  cloud.record = undefined
  tablet = new Device(folder)
  useCanvasStore.setState({
    pages: createDefaultPages(),
    currentPageId: 'page-1',
    components: [],
    tokensData: createEmptyTokensData(),
    saveErrors: {},
    notice: null,
    boardAccess: access,
    cloudLink: null,
    cloudProblem: null,
    cloudSyncedAt: null,
    isCloudSigningIn: false,
    showCloudDialog: false,
  })
})

describe('サインイン', () => {
  it('戻ってきたら、つないで知らせる', async () => {
    await signInAs(TARO)
    expect(store().cloudLink).toMatchObject({ account: TARO, isActive: true })
    expect(store().notice?.text).toBe(CLOUD_LABELS.signedIn)
    expect(store().isCloudSigningIn).toBe(false)
  })

  it('取りやめていたら、何も変えない', async () => {
    account.finishSignIn.mockResolvedValueOnce(null)
    await store().startCloud()
    expect(store()).toMatchObject({ cloudLink: null, cloudProblem: null, showCloudDialog: false })
  })

  it('失敗したら、理由を見せる', async () => {
    account.finishSignIn.mockRejectedValueOnce(new CloudError('failed'))
    await store().startCloud()
    expect(store()).toMatchObject({ cloudProblem: 'failed', showCloudDialog: true })
  })
})

describe('つながりを保存できないとき', () => {
  it('つながったことにせず、理由を見せる', async () => {
    vi.spyOn(console, 'warn').mockImplementationOnce(() => undefined)
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await signInAs(TARO)
    expect(store()).toMatchObject({
      cloudLink: null,
      cloudProblem: 'unsaved',
      showCloudDialog: true,
      notice: null,
    })
  })
})

describe('同期', () => {
  beforeEach(() => signInAs(TARO))

  it('手元の内容を送り、ほかの端末の内容を受け取る', async () => {
    drawOn('mac')
    expect(await store().syncCloud()).toBeNull()
    await tablet.sync()
    expect(tablet.texts).toEqual([['mac']])
    tablet.write('ページ 1', 'mac', 'tablet')
    await tablet.sync()
    await store().syncCloud()
    expect(store().pages[0].canvasData).toBe(canvasOf('mac', 'tablet'))
    expect(store().cloudSyncedAt).not.toBeNull()
  })

  it('両方で変えたページを分けたら知らせる', async () => {
    drawOn('mac')
    await store().syncCloud()
    await tablet.sync()
    tablet.write('ページ 1', 'tablet')
    await tablet.sync()
    drawOn('mac 2')
    await store().syncCloud()
    expect(store().pages).toHaveLength(2)
    expect(store().notice?.text).toBe(CLOUD_LABELS.copied)
  })

  it('手元に保存できていない間は送らない', async () => {
    useCanvasStore.setState({ saveErrors: { pages: 'full' } })
    expect(await store().syncCloud()).toMatchObject({ kind: 'unsaved' })
    expect(folder.writes).toEqual([])
  })

  it('手元に保存し終えるまで、控えを書かない', async () => {
    drawOn('mac')
    vi.mocked(waitForSaves).mockRejectedValueOnce(new Error('full'))
    expect(await store().syncCloud()).toMatchObject({ kind: 'unsaved' })
    expect(saveSyncRecord).not.toHaveBeenCalled()
  })

  it('操作の途中なら、問い合わせずに後回しにし、問題としては見せない', async () => {
    useCanvasStore.setState({ boardAccess: { ...access, read: () => null } })
    folder.onOpen = () => expect.unreachable()
    expect(await store().syncCloud()).toMatchObject({ kind: 'postponed' })
    expect(store().cloudProblem).toBeNull()
  })

  it('続けて頼んでも、1回にまとめる', async () => {
    drawOn('mac')
    await Promise.all([store().syncCloud(), store().syncCloud()])
    expect(folder.writes.filter((name) => name === 'board.json')).toHaveLength(1)
  })

  it('問題は、次に同期できるまで残る', async () => {
    drawOn('mac')
    folder.onWrite = () => {
      throw new CloudError('full')
    }
    await store().syncCloud()
    expect(store().cloudProblem).toBe('full')
    folder.onWrite = null
    await store().syncCloud()
    expect(store().cloudProblem).toBeNull()
  })

  it('利用者が保存を頼んだら、同期もする', async () => {
    drawOn('mac')
    useCanvasStore.setState({ loadedPageId: 'page-1' })
    await store().saveNow()
    expect(store().notice?.text).toBe(NOTICE_LABELS.savedAndSyncing)
    await vi.waitFor(() => expect(folder.board.pages).toHaveLength(1))
  })
})

describe('やめる', () => {
  beforeEach(async () => {
    await signInAs(TARO)
    drawOn('mac')
    await store().syncCloud()
  })

  it('同じアカウントでつなぎ直すと、その間に消したことも伝わる', async () => {
    store().addPage('B')
    await store().syncCloud()
    await store().signOutOfCloud()
    expect(account.signOut).toHaveBeenCalledWith('taro')
    expect(await store().syncCloud()).toBeNull()
    store().removePage(store().pages[1].id)
    await signInAs(TARO)
    await store().syncCloud()
    expect(folder.board.pages.map(({ name }) => name)).toEqual(['ページ 1'])
    expect([...readRemovedIds()]).toEqual([])
  })

  it('すべてのページを消去しても、クラウドの内容は消えない', async () => {
    store().resetAll()
    expect(readCloudLink()).toBeNull()
    expect(store().cloudLink).toBeNull()
    trackRemovals([{ id: 'page-1' }], [])
    await store().syncCloud()
    expect(folder.board.pages).toHaveLength(1)
    await signInAs(TARO)
    await store().syncCloud()
    expect(store().pages.map(({ canvasData }) => canvasData)).toEqual([canvasOf('mac')])
  })

  it('合わせている途中でやめたら、その後は手元を変えない', async () => {
    await tablet.sync()
    tablet.write('ページ 1', 'tablet')
    await tablet.sync()
    folder.onOpen = (name) => {
      if (name.startsWith('page-')) void store().signOutOfCloud()
    }
    await store().syncCloud()
    expect(store().pages[0].canvasData).toBe(canvasOf('mac'))
    expect(store().cloudProblem).toBeNull()
  })
})
