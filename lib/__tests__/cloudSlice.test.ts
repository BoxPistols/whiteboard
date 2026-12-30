import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOUD_LABELS, CLOUD_PLACE_LABELS, NOTICE_LABELS } from '@/lib/editor/labels'
import { createDefaultPages } from '@/lib/editor/pageList'
import { saveSyncRecord, waitForSaves } from '@/lib/storage'
import { useCanvasStore } from '@/lib/store'
import { CloudError } from '@/lib/sync/cloudError'
import { pauseCloudLink, readCloudLink, readRemovedIds, trackRemovals } from '@/lib/sync/cloudLink'
import type { CloudAccount } from '@/lib/sync/cloudTypes'
import { requestFolderAccess } from '@/lib/sync/pickedFolder'
import type { BoardAccess } from '@/lib/sync/syncTypes'
import { createEmptyTokensData } from '@/lib/tokens/tokenConstants'
import { canvasOf, Device, MemoryFolder } from '@/tests/cloudDevices'
import { FakeDirectory } from '@/tests/fakeDirectory'

const cloud = vi.hoisted(() => ({
  folder: null as unknown,
  record: undefined as unknown,
  pickedRecords: new Map<string, unknown>(),
}))
const account = vi.hoisted(() => ({
  isOneDriveEnabled: true,
  isReturningFromSignIn: vi.fn(() => true),
  finishSignIn: vi.fn(),
  signIn: vi.fn(() => Promise.resolve()),
  signOut: vi.fn(() => Promise.resolve()),
  createTokenGetter: vi.fn(),
}))
const server = vi.hoisted(() => ({
  isFirebaseEnabled: true,
  prepareFirebaseSignIn: vi.fn(),
  signInFirebase: vi.fn(),
  signOutFirebase: vi.fn(() => Promise.resolve()),
  createStoreOpener: vi.fn(),
}))
vi.mock('@/lib/sync/oneDriveAccount', () => account)
vi.mock('@/lib/sync/firebaseAccount', () => server)
vi.mock('@/lib/sync/firebaseClient', () => server)
vi.mock('@/lib/sync/firebaseFolder', () => ({ createFirebaseFolder: () => cloud.folder }))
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
  loadFolderRecords: vi.fn(async () => [...cloud.pickedRecords.values()]),
  saveFolderRecord: vi.fn(async (id: string, record: unknown) => {
    cloud.pickedRecords.set(id, record)
  }),
}))

const TARO: CloudAccount = { place: 'oneDrive', id: 'taro', name: 'taro@example.com' }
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
const signInAs = async (user: CloudAccount) => {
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
  cloud.pickedRecords.clear()
  account.isOneDriveEnabled = true
  server.isFirebaseEnabled = true
  account.isReturningFromSignIn.mockReturnValue(true)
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
    cloudPlace: 'folder',
    cloudProblem: null,
    cloudSyncedAt: null,
    isCloudConnecting: false,
    showCloudDialog: false,
  })
})

describe('サインイン', () => {
  it('戻ってきたら、つないで知らせる', async () => {
    await signInAs(TARO)
    expect(store().cloudLink).toMatchObject({ account: TARO, isActive: true })
    expect(store().notice?.text).toBe(CLOUD_PLACE_LABELS.oneDrive.connected)
    expect(store().isCloudConnecting).toBe(false)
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
    await store().stopCloud()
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
      if (name.startsWith('page-')) void store().stopCloud()
    }
    await store().syncCloud()
    expect(store().pages[0].canvasData).toBe(canvasOf('mac'))
    expect(store().cloudProblem).toBeNull()
  })
})

describe('パソコンのフォルダ', () => {
  let picked: FakeDirectory
  const pick = async (directory: FakeDirectory | null) => {
    window.showDirectoryPicker = async () => {
      if (!directory) throw new DOMException('', 'AbortError')
      return directory.handle
    }
    await store().connectCloud('folder')
    await store().syncCloud()
  }
  const boardsIn = async (directory: FakeDirectory) => {
    const app = await directory.getDirectoryHandle('The White Board')
    return [...(await app.getDirectoryHandle('devices')).body.files.values()].map(
      ({ text }) => JSON.parse(text) as { pages: { name: string }[] }
    )
  }

  beforeEach(() => {
    account.isOneDriveEnabled = false
    account.isReturningFromSignIn.mockReturnValue(false)
    picked = FakeDirectory.create('OneDrive')
    return () => delete window.showDirectoryPicker
  })

  it('選んだらすぐに送り、知らせる', async () => {
    drawOn('mac')
    await pick(picked)
    expect(store()).toMatchObject({
      cloudLink: { account: { place: 'folder', name: 'OneDrive' }, isActive: true },
      cloudProblem: null,
      isCloudConnecting: false,
    })
    expect(store().notice?.text).toBe(CLOUD_PLACE_LABELS.folder.connected)
    expect(await boardsIn(picked)).toMatchObject([{ pages: [{ name: 'ページ 1' }] }])
  })

  it('選ぶのを取りやめたら、何も変えない', async () => {
    await pick(null)
    expect(store()).toMatchObject({ cloudLink: null, cloudProblem: null, isCloudConnecting: false })
  })

  it('開き直した後に許可が要るなら、許可してもらってから続ける', async () => {
    drawOn('mac')
    await pick(picked)
    Object.assign(picked.access, { state: 'prompt', answer: 'denied' })
    store().addPage('B')
    expect(await store().syncCloud()).toMatchObject({ kind: 'expired' })
    await store().renewCloud()
    expect(store().cloudProblem).toBe('expired')
    picked.access.state = 'prompt'
    picked.access.answer = 'granted'
    await store().renewCloud()
    expect(await store().syncCloud()).toBeNull()
    expect(store().cloudProblem).toBeNull()
    expect((await boardsIn(picked))[0].pages).toHaveLength(2)
  })

  it('やめて、同じフォルダを選び直すと、その間に消したことも伝わる', async () => {
    drawOn('mac')
    store().addPage('B')
    await pick(picked)
    await store().stopCloud()
    expect(account.signOut).not.toHaveBeenCalled()
    store().removePage(store().pages[1].id)
    await pick(picked.pickAgain())
    expect(await boardsIn(picked)).toMatchObject([{ pages: [{ name: 'ページ 1' }] }])
  })

  it('許可を待つ間に、別のタブでつなぎ直していたら、前のフォルダの問題は見せない', async () => {
    await pick(picked)
    picked.requestPermission = async () => {
      const link = { id: 'other', account: TARO, isActive: true }
      localStorage.setItem('twb-cloud', JSON.stringify(link))
      account.isOneDriveEnabled = true
      store().reloadCloudLink()
      return 'denied'
    }
    await store().renewCloud()
    expect(store()).toMatchObject({ cloudLink: { id: 'other' }, cloudProblem: null })
    expect(store().isCloudConnecting).toBe(false)
  })

  it('別のフォルダにつなげなくても、前のフォルダとの同期は、開き直した後も続く', async () => {
    drawOn('mac')
    await pick(picked)
    vi.spyOn(console, 'warn').mockImplementationOnce(() => undefined)
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    window.showDirectoryPicker = async () => FakeDirectory.create('iCloud').handle
    await store().connectCloud('folder')
    expect(store()).toMatchObject({
      cloudLink: { account: { name: 'OneDrive' }, isActive: true },
      cloudProblem: 'unsaved',
    })
    expect(await requestFolderAccess(store().cloudLink!.account.id)).toBe(true)
  })

  it('別のフォルダを選び直したら、手元の内容をすべて送る', async () => {
    drawOn('mac')
    await pick(picked)
    const moved = FakeDirectory.create('iCloud')
    await pick(moved)
    expect(store().cloudLink?.account.name).toBe('iCloud')
    expect(await boardsIn(moved)).toMatchObject([{ pages: [{ name: 'ページ 1' }] }])
    expect(store().pages).toHaveLength(1)
  })

  it('届いていないファイルがあっても、ほかをそろえた時刻は残す', async () => {
    await pick(picked)
    const devices = await (
      await picked.getDirectoryHandle('The White Board')
    ).getDirectoryHandle('devices')
    const broken = `board-${crypto.randomUUID()}.json`
    devices.body.files.set(broken, { text: '{', lastModified: 1 })
    useCanvasStore.setState({ cloudSyncedAt: null })
    expect(await store().syncCloud()).toMatchObject({ kind: 'partial' })
    expect(store().cloudProblem).toBe('partial')
    expect(store().cloudSyncedAt).not.toBeNull()
  })

  it('サインインの設定が無くなっていたら、前の OneDrive とのつながりは使わない', async () => {
    const link = { id: 'link', account: TARO, isActive: true }
    localStorage.setItem('twb-cloud', JSON.stringify(link))
    await store().startCloud()
    expect(store().cloudLink).toBeNull()
    account.isOneDriveEnabled = true
    await store().startCloud()
    expect(store()).toMatchObject({ cloudLink: link, cloudPlace: 'oneDrive' })
  })
})

describe('サーバー（Firebase）', () => {
  const USER: CloudAccount = { place: 'firebase', id: 'uid', name: 'taro@example.com' }

  beforeEach(() => account.isReturningFromSignIn.mockReturnValue(false))

  it('画面を開いたときに、サインインの用意をする', () => {
    store().setShowCloudDialog(true)
    expect(server.prepareFirebaseSignIn).toHaveBeenCalledOnce()
    store().setShowCloudDialog(false)
    server.isFirebaseEnabled = false
    store().setShowCloudDialog(true)
    expect(server.prepareFirebaseSignIn).toHaveBeenCalledOnce()
  })

  it('サインインしたら、すぐに送り、ほかの端末に届く', async () => {
    drawOn('iPhone')
    server.signInFirebase.mockResolvedValueOnce(USER)
    await store().connectCloud('firebase')
    await store().syncCloud()
    expect(store()).toMatchObject({
      cloudLink: { account: USER, isActive: true },
      cloudProblem: null,
      isCloudConnecting: false,
    })
    expect(store().notice?.text).toBe(CLOUD_PLACE_LABELS.firebase.connected)
    await tablet.sync()
    expect(tablet.texts).toEqual([['iPhone']])
  })

  it('同期の画面を開いている間は、知らせを重ねない', async () => {
    server.signInFirebase.mockResolvedValueOnce(USER)
    store().setShowCloudDialog(true)
    await store().connectCloud('firebase')
    expect(store()).toMatchObject({ cloudLink: { account: USER }, notice: null })
  })

  it('取りやめたら、何も変えない', async () => {
    server.signInFirebase.mockResolvedValueOnce(null)
    await store().connectCloud('firebase')
    expect(store()).toMatchObject({ cloudLink: null, cloudProblem: null, isCloudConnecting: false })
  })

  it('許可していないアカウントでは、つながったことにしない', async () => {
    folder.prepare = () => Promise.reject(new CloudError('denied'))
    server.signInFirebase.mockResolvedValueOnce(USER)
    await store().connectCloud('firebase')
    expect(store()).toMatchObject({ cloudLink: null, cloudProblem: 'denied', notice: null })
    expect(readCloudLink()).toBeNull()
  })

  it('期限が切れたら、同じアカウントでサインインし直して、続きから合わせる', async () => {
    server.signInFirebase.mockResolvedValue(USER)
    await store().connectCloud('firebase')
    const linkId = store().cloudLink?.id
    useCanvasStore.setState({ cloudProblem: 'expired' })
    await store().renewCloud()
    expect(server.signInFirebase).toHaveBeenLastCalledWith(USER.name)
    expect(store()).toMatchObject({ cloudLink: { id: linkId }, cloudProblem: null })
  })

  it('同期をやめると、サインアウトもする', async () => {
    server.signInFirebase.mockResolvedValueOnce(USER)
    await store().connectCloud('firebase')
    await store().stopCloud()
    expect(server.signOutFirebase).toHaveBeenCalled()
    expect(account.signOut).not.toHaveBeenCalled()
    expect(store().cloudLink?.isActive).toBe(false)
  })

  it('サインインし直す間に同期をやめたら、やめたままにする', async () => {
    server.signInFirebase.mockResolvedValue(USER)
    await store().connectCloud('firebase')
    await store().syncCloud()
    let finish = () => undefined as void
    folder.prepare = () => new Promise<void>((resolve) => (finish = resolve))
    const renewing = store().renewCloud()
    await vi.waitFor(() => expect(server.signInFirebase).toHaveBeenCalledTimes(2))
    await store().stopCloud()
    server.signOutFirebase.mockClear()
    finish()
    await renewing
    expect(store()).toMatchObject({ cloudLink: { isActive: false }, isCloudConnecting: false })
    expect(readCloudLink()?.isActive).toBe(false)
    expect(server.signOutFirebase).toHaveBeenCalled()
  })

  it('サインインし直す間に別のタブで同期をやめたら、知らせが届く前でも、やめたままにする', async () => {
    server.signInFirebase.mockResolvedValue(USER)
    await store().connectCloud('firebase')
    await store().syncCloud()
    // 別のタブが保存した内容は、storage の知らせより先に読めることがある
    folder.prepare = async () => pauseCloudLink()
    await store().renewCloud()
    expect(readCloudLink()?.isActive).toBe(false)
    expect(store().cloudLink?.isActive).toBe(false)
  })

  it('やめた後に届いた失敗は、見せない', async () => {
    server.signInFirebase.mockResolvedValue(USER)
    await store().connectCloud('firebase')
    await store().syncCloud()
    let fail = () => undefined as void
    folder.prepare = () =>
      new Promise<void>((_, reject) => (fail = () => reject(new CloudError('expired'))))
    const renewing = store().renewCloud()
    await vi.waitFor(() => expect(server.signInFirebase).toHaveBeenCalledTimes(2))
    await store().stopCloud()
    fail()
    await renewing
    expect(store().cloudProblem).toBeNull()
  })

  it('設定が無くなっていたら、前のつながりは使わない', async () => {
    const link = { id: 'link', account: USER, isActive: true }
    localStorage.setItem('twb-cloud', JSON.stringify(link))
    server.isFirebaseEnabled = false
    await store().startCloud()
    expect(store().cloudLink).toBeNull()
    server.isFirebaseEnabled = true
    await store().startCloud()
    expect(store()).toMatchObject({ cloudLink: link, cloudPlace: 'firebase' })
  })
})
