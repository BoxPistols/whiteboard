import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MainMenu from '@/components/board/MainMenu'
import {
  CLOUD_LABELS,
  CLOUD_PLACE_LABELS,
  CLOUD_PROBLEM_LABELS,
  FILE_LABELS,
  PANEL_LABELS,
} from '@/lib/editor/labels'
import { isModalOpen } from '@/lib/editor/modals'
import { useCanvasStore } from '@/lib/store'
import type { CloudProblem } from '@/lib/sync/cloudError'
import type { CloudLink } from '@/lib/sync/cloudLink'
import CloudDialog from '../CloudDialog'
import CloudIndicator from '../CloudIndicator'

const account = vi.hoisted(() => ({
  isOneDriveEnabled: false,
  isReturningFromSignIn: vi.fn(() => false),
  finishSignIn: vi.fn(),
  signIn: vi.fn(() => Promise.resolve()),
  signOut: vi.fn(() => Promise.resolve()),
  createTokenGetter: vi.fn(() => () => Promise.resolve('token')),
}))
vi.mock('@/lib/sync/oneDriveAccount', () => account)
const server = vi.hoisted(() => ({
  isFirebaseEnabled: false,
  prepareFirebaseSignIn: vi.fn(),
  signInFirebase: vi.fn(),
  signOutFirebase: vi.fn(() => Promise.resolve()),
  createStoreOpener: vi.fn(),
}))
vi.mock('@/lib/sync/firebaseAccount', () => server)
vi.mock('@/lib/sync/firebaseClient', () => server)
const picked = vi.hoisted(() => ({
  canPickFolder: vi.fn(() => true),
  pickFolder: vi.fn(),
  requestFolderAccess: vi.fn(),
  openPickedFolder: vi.fn(),
}))
vi.mock('@/lib/sync/pickedFolder', () => picked)

const FOLDER: CloudLink = {
  id: 'link',
  account: { place: 'folder', id: 'picked', name: 'ホワイトボード' },
  isActive: true,
}
const ONE_DRIVE: CloudLink = {
  id: 'link',
  account: { place: 'oneDrive', id: 'taro', name: 'taro@example.com' },
  isActive: true,
}
const FIREBASE: CloudLink = {
  id: 'link',
  account: { place: 'firebase', id: 'uid', name: 'taro@example.com' },
  isActive: true,
}
const { folder: LABELS, oneDrive: ONE_DRIVE_LABELS, firebase: SERVER_LABELS } = CLOUD_PLACE_LABELS
const { folder: PROBLEMS } = CLOUD_PROBLEM_LABELS
const store = () => useCanvasStore.getState()
const { syncCloud: originalSync } = store()
const syncCloud = vi.fn<typeof originalSync>()
const button = (name: string) => screen.queryByRole('button', { name })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const link = (cloudLink: CloudLink) => {
  localStorage.setItem('twb-cloud', JSON.stringify(cloudLink))
  useCanvasStore.setState({ cloudLink, cloudPlace: cloudLink.account.place })
}
// 選んでいる途中で止める。返り値で終える
const holdPicker = () => {
  let finish: (account: CloudLink['account'] | null) => void = () => undefined
  picked.pickFolder.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    })
  )
  return (value: CloudLink['account'] | null) => act(async () => finish(value))
}
// 描いたものを保存し終えてから、Microsoft の画面へ移る
const waitForSignIn = (name?: string) =>
  waitFor(() => expect(account.signIn).toHaveBeenCalledWith(name))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  account.isOneDriveEnabled = false
  server.isFirebaseEnabled = false
  picked.canPickFolder.mockReturnValue(true)
  syncCloud.mockResolvedValue(null)
  useCanvasStore.setState({
    syncCloud,
    cloudLink: null,
    cloudPlace: 'folder',
    cloudProblem: null,
    cloudSyncedAt: null,
    isCloudConnecting: false,
    isCloudSyncing: false,
    showCloudDialog: false,
    saveErrors: {},
  })
  return () => useCanvasStore.setState({ syncCloud: originalSync })
})

describe('メニュー', () => {
  it('同期の画面を開く。開いている間は、背後のボードをキー操作で変えない', () => {
    link(FOLDER)
    render(<MainMenu />)
    press(FILE_LABELS.menu)
    expect(screen.getByRole('menu')).toHaveTextContent(FILE_LABELS.autoSync)
    fireEvent.click(screen.getByRole('menuitem', { name: CLOUD_LABELS.title }))
    expect(store().showCloudDialog).toBe(true)
    expect(isModalOpen()).toBe(true)
  })

  it('同期していないときは、保存先がこのブラウザだと分かるようにする', () => {
    link({ ...FOLDER, isActive: false })
    render(<MainMenu />)
    press(FILE_LABELS.menu)
    expect(screen.getByRole('menu')).toHaveTextContent(FILE_LABELS.autoSave)
  })

  it('止まっているときは、理由を出す', () => {
    link(FOLDER)
    useCanvasStore.setState({ cloudProblem: 'gone' })
    render(<MainMenu />)
    press(FILE_LABELS.menu)
    expect(screen.getByRole('menu')).toHaveTextContent(PROBLEMS.gone.title)
  })
})

describe('同期を始める画面', () => {
  const dialog = () => screen.getByRole('dialog')
  beforeEach(() => useCanvasStore.setState({ showCloudDialog: true }))

  it('保存先を説明し、選んだフォルダとつなぐ', async () => {
    const finish = holdPicker()
    render(<CloudDialog />)
    expect(dialog()).toHaveTextContent(LABELS.privacy)
    expect(dialog()).not.toHaveTextContent(ONE_DRIVE_LABELS.intro)
    press(LABELS.connect)
    expect(button(LABELS.connecting)).toBeDisabled()
    await finish(FOLDER.account)
    expect(dialog()).toHaveTextContent(FOLDER.account.name)
    expect(syncCloud).toHaveBeenCalled()
  })

  it('選ぶのを取りやめたら、はじめの説明に戻る', async () => {
    const finish = holdPicker()
    render(<CloudDialog />)
    press(LABELS.connect)
    await finish(null)
    expect(button(LABELS.connect)).toBeEnabled()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('フォルダを選べないブラウザでは、使えるブラウザと、ほかの移し方を伝える', () => {
    picked.canPickFolder.mockReturnValue(false)
    render(<CloudDialog />)
    expect(dialog()).toHaveTextContent(CLOUD_LABELS.unavailable)
    expect(dialog()).toHaveTextContent(FILE_LABELS.exportJson)
    expect(button(LABELS.connect)).toBeNull()
  })

  it('OneDrive にサインインできる設定なら、どちらかを選べる', async () => {
    account.isOneDriveEnabled = true
    render(<CloudDialog />)
    expect(dialog()).toHaveTextContent(LABELS.intro)
    expect(dialog()).toHaveTextContent(ONE_DRIVE_LABELS.intro)
    press(ONE_DRIVE_LABELS.connect)
    expect(button(ONE_DRIVE_LABELS.connecting)).toBeDisabled()
    expect(button(LABELS.connect)).toBeDisabled()
    await waitForSignIn()
  })

  it('サーバーに置ける設定なら、フォルダを選べない iPhone でも始められる', async () => {
    picked.canPickFolder.mockReturnValue(false)
    server.isFirebaseEnabled = true
    server.signInFirebase.mockResolvedValueOnce(null)
    render(<CloudDialog />)
    expect(dialog()).toHaveTextContent(SERVER_LABELS.intro)
    expect(dialog()).not.toHaveTextContent(CLOUD_LABELS.unavailable)
    press(SERVER_LABELS.connect)
    expect(button(SERVER_LABELS.connecting)).toBeDisabled()
    await waitFor(() => expect(button(SERVER_LABELS.connect)).toBeEnabled())
  })
})

describe('同期を確かめる画面', () => {
  beforeEach(() => {
    link(FOLDER)
    useCanvasStore.setState({ showCloudDialog: true })
  })

  it('つないだ先と、今すぐ同期を出す', () => {
    render(<CloudDialog />)
    expect(screen.getByRole('dialog')).toHaveTextContent(FOLDER.account.name)
    press(CLOUD_LABELS.syncNow)
    expect(syncCloud).toHaveBeenCalled()
  })

  it('許可が要るときは、許可すると同期する', async () => {
    picked.requestFolderAccess.mockResolvedValueOnce(true)
    useCanvasStore.setState({ cloudProblem: 'expired' })
    render(<CloudDialog />)
    expect(screen.getByRole('status')).toHaveTextContent(PROBLEMS.expired.hint)
    press(LABELS.renew)
    expect(button(LABELS.connecting)).toBeDisabled()
    expect(button(CLOUD_LABELS.syncNow)).toBeNull()
    await waitFor(() => expect(syncCloud).toHaveBeenCalled())
    expect(picked.requestFolderAccess).toHaveBeenCalledWith(FOLDER.account.id)
  })

  it('許可されなければ、許可が要ることを伝え続ける', async () => {
    picked.requestFolderAccess.mockResolvedValueOnce(false)
    useCanvasStore.setState({ cloudProblem: 'expired' })
    render(<CloudDialog />)
    press(LABELS.renew)
    await waitFor(() => expect(button(LABELS.renew)).toBeEnabled())
    expect(screen.getByRole('status')).toHaveTextContent(PROBLEMS.expired.title)
    expect(syncCloud).not.toHaveBeenCalled()
  })

  it('フォルダが見つからなければ、選び直せる', async () => {
    const finish = holdPicker()
    useCanvasStore.setState({ cloudProblem: 'gone' })
    render(<CloudDialog />)
    press(LABELS.reconnect)
    await finish({ ...FOLDER.account, id: 'moved' })
    expect(store()).toMatchObject({ cloudProblem: null, cloudLink: { account: { id: 'moved' } } })
    expect(syncCloud).toHaveBeenCalled()
  })

  it('同期をやめると、はじめの説明に戻る', () => {
    render(<CloudDialog />)
    press(CLOUD_LABELS.stop)
    expect(button(LABELS.connect)).toBeInTheDocument()
    expect(account.signOut).not.toHaveBeenCalled()
  })
})

describe('サーバー（Firebase）につないでいるとき', () => {
  beforeEach(() => {
    server.isFirebaseEnabled = true
    link(FIREBASE)
    useCanvasStore.setState({ showCloudDialog: true })
  })

  it.each(['expired', 'blocked'] as const)('%s なら、サインインし直せる', async (cloudProblem) => {
    server.signInFirebase.mockResolvedValueOnce(null)
    useCanvasStore.setState({ cloudProblem })
    render(<CloudDialog />)
    expect(screen.getByRole('status')).toHaveTextContent(
      CLOUD_PROBLEM_LABELS.firebase[cloudProblem].hint
    )
    press(SERVER_LABELS.renew)
    await waitFor(() => expect(button(SERVER_LABELS.renew)).toBeEnabled())
    expect(server.signInFirebase).toHaveBeenCalledWith(FIREBASE.account.name)
  })

  it('許可されていなければ、アカウントを選び直せる', async () => {
    server.signInFirebase.mockResolvedValueOnce(null)
    useCanvasStore.setState({ cloudProblem: 'denied' })
    render(<CloudDialog />)
    press(SERVER_LABELS.reconnect)
    await waitFor(() => expect(button(SERVER_LABELS.reconnect)).toBeEnabled())
    expect(server.signInFirebase).toHaveBeenCalledWith(undefined)
  })
})

describe('OneDrive にサインインしているとき', () => {
  beforeEach(() => {
    account.isOneDriveEnabled = true
    link(ONE_DRIVE)
    useCanvasStore.setState({ showCloudDialog: true })
  })

  it('期限が切れたら、同じアカウントでサインインし直せる', async () => {
    useCanvasStore.setState({ cloudProblem: 'expired' })
    render(<CloudDialog />)
    expect(screen.getByRole('status')).toHaveTextContent(CLOUD_PROBLEM_LABELS.oneDrive.expired.hint)
    press(ONE_DRIVE_LABELS.renew)
    expect(button(ONE_DRIVE_LABELS.connecting)).toBeDisabled()
    expect(button(CLOUD_LABELS.syncNow)).toBeNull()
    await waitForSignIn(ONE_DRIVE.account.name)
  })

  it('同期をやめると、サインアウトもする', async () => {
    render(<CloudDialog />)
    press(CLOUD_LABELS.stop)
    await waitFor(() => expect(account.signOut).toHaveBeenCalledWith('taro'))
    expect(button(ONE_DRIVE_LABELS.connect)).toBeInTheDocument()
  })
})

describe('止まっている印', () => {
  const mark = () => screen.queryByRole('status')
  beforeEach(() => link(FOLDER))

  it('許可が要るときは、その場で許可できる', async () => {
    picked.requestFolderAccess.mockResolvedValueOnce(true)
    render(<CloudIndicator />)
    expect(mark()).toBeNull()
    act(() => useCanvasStore.setState({ cloudProblem: 'expired' }))
    expect(mark()).toHaveTextContent(PROBLEMS.expired.title)
    press(LABELS.renew)
    await waitFor(() => expect(syncCloud).toHaveBeenCalled())
  })

  it('ほかの理由なら、詳しい説明を開く。開いている間は、印を重ねて出さない', () => {
    useCanvasStore.setState({ cloudProblem: 'full' })
    render(<CloudIndicator />)
    press(CLOUD_LABELS.showDetail)
    expect(store().showCloudDialog).toBe(true)
    expect(mark()).toBeNull()
  })

  it('消すと、別の理由になるまで出さない', () => {
    useCanvasStore.setState({ cloudProblem: 'expired' })
    render(<CloudIndicator />)
    press(PANEL_LABELS.close)
    expect(mark()).toBeNull()
    act(() => useCanvasStore.setState({ cloudProblem: 'full' }))
    expect(mark()).toHaveTextContent(PROBLEMS.full.title)
  })

  it('消した後に直って、また同じことが起きたら、もう一度出す', () => {
    const show = (cloudProblem: CloudProblem | null) =>
      act(() => useCanvasStore.setState({ cloudProblem }))
    useCanvasStore.setState({ cloudProblem: 'full' })
    render(<CloudIndicator />)
    press(PANEL_LABELS.close)
    // つながらない間は、直ったかどうかが分からない
    show('offline')
    show('full')
    expect(mark()).toBeNull()
    show(null)
    show('full')
    expect(mark()).toHaveTextContent(PROBLEMS.full.title)
  })

  it('オフラインと、手元の保存の失敗では出さない', () => {
    render(<CloudIndicator />)
    act(() => useCanvasStore.setState({ cloudProblem: 'offline' }))
    expect(mark()).toBeNull()
    act(() => useCanvasStore.setState({ cloudProblem: 'unsaved' }))
    expect(mark()).toBeNull()
  })

  it('ファイルが届く途中のことは、フォルダでは出さず、OneDrive では出す', () => {
    useCanvasStore.setState({ cloudProblem: 'partial' })
    render(<CloudIndicator />)
    expect(mark()).toBeNull()
    act(() => link(ONE_DRIVE))
    expect(mark()).toHaveTextContent(CLOUD_PROBLEM_LABELS.oneDrive.partial.title)
  })
})
