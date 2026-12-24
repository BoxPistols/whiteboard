import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MainMenu from '@/components/board/MainMenu'
import { CLOUD_LABELS, CLOUD_PROBLEM_LABELS, FILE_LABELS, PANEL_LABELS } from '@/lib/editor/labels'
import { isModalOpen } from '@/lib/editor/modals'
import { useCanvasStore } from '@/lib/store'
import type { CloudProblem } from '@/lib/sync/cloudError'
import CloudDialog from '../CloudDialog'
import CloudIndicator from '../CloudIndicator'

const account = vi.hoisted(() => ({
  isOneDriveEnabled: true,
  isReturningFromSignIn: vi.fn(() => false),
  finishSignIn: vi.fn(),
  signIn: vi.fn(() => Promise.resolve()),
  signOut: vi.fn(() => Promise.resolve()),
  createTokenGetter: vi.fn(() => () => Promise.resolve('token')),
}))
vi.mock('@/lib/sync/oneDriveAccount', () => account)

const LINK = { id: 'link', account: { id: 'taro', name: 'taro@example.com' }, isActive: true }
const store = () => useCanvasStore.getState()
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
// 描いたものを保存し終えてから、Microsoft の画面へ移る
const waitForSignIn = (name?: string) =>
  waitFor(() => expect(account.signIn).toHaveBeenCalledWith(name))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.setItem('twb-cloud', JSON.stringify(LINK))
  useCanvasStore.setState({
    cloudLink: LINK,
    cloudProblem: null,
    cloudSyncedAt: null,
    isCloudSigningIn: false,
    isCloudSyncing: false,
    showCloudDialog: false,
    saveErrors: {},
  })
})

describe('メニュー', () => {
  it('同期の画面を開く。開いている間は、背後のボードをキー操作で変えない', () => {
    render(<MainMenu />)
    press(FILE_LABELS.menu)
    expect(screen.getByRole('menu')).toHaveTextContent(FILE_LABELS.autoSync)
    fireEvent.click(screen.getByRole('menuitem', { name: CLOUD_LABELS.title }))
    expect(store().showCloudDialog).toBe(true)
    expect(isModalOpen()).toBe(true)
  })

  it('同期していないときは、保存先がこのブラウザだと分かるようにする', () => {
    useCanvasStore.setState({ cloudLink: { ...LINK, isActive: false } })
    render(<MainMenu />)
    press(FILE_LABELS.menu)
    expect(screen.getByRole('menu')).toHaveTextContent(FILE_LABELS.autoSave)
  })

  it('止まっているときは、理由を出す', () => {
    useCanvasStore.setState({ cloudProblem: 'offline' })
    render(<MainMenu />)
    press(FILE_LABELS.menu)
    expect(screen.getByRole('menu')).toHaveTextContent(CLOUD_PROBLEM_LABELS.offline.title)
  })
})

describe('同期の画面', () => {
  beforeEach(() => useCanvasStore.setState({ showCloudDialog: true }))

  it('つないでいなければ、保存先の説明とサインインを出す', async () => {
    useCanvasStore.setState({ cloudLink: null })
    render(<CloudDialog />)
    expect(screen.getByRole('dialog')).toHaveTextContent(CLOUD_LABELS.privacy)
    press(CLOUD_LABELS.signIn)
    expect(screen.getByRole('button', { name: CLOUD_LABELS.signingIn })).toBeDisabled()
    await waitForSignIn()
  })

  it('つないでいれば、アカウントと、今すぐ同期を出す', () => {
    const syncCloud = vi.fn(() => Promise.resolve(null))
    const { syncCloud: original } = store()
    useCanvasStore.setState({ syncCloud })
    render(<CloudDialog />)
    expect(screen.getByRole('dialog')).toHaveTextContent(LINK.account.name)
    press(CLOUD_LABELS.syncNow)
    expect(syncCloud).toHaveBeenCalled()
    act(() => useCanvasStore.setState({ syncCloud: original }))
  })

  it('期限が切れたら、同じアカウントでサインインし直せる', async () => {
    useCanvasStore.setState({ cloudProblem: 'expired' })
    render(<CloudDialog />)
    expect(screen.getByRole('status')).toHaveTextContent(CLOUD_PROBLEM_LABELS.expired.hint)
    press(CLOUD_LABELS.signInAgain)
    await waitForSignIn(LINK.account.name)
  })

  it('サインインし直している間は、同期を押せない', async () => {
    useCanvasStore.setState({ cloudProblem: 'expired' })
    render(<CloudDialog />)
    press(CLOUD_LABELS.signInAgain)
    expect(screen.getByRole('button', { name: CLOUD_LABELS.signingIn })).toBeDisabled()
    expect(screen.queryByRole('button', { name: CLOUD_LABELS.syncNow })).toBeNull()
    await waitForSignIn(LINK.account.name)
  })

  it('同期をやめると、はじめの説明に戻る', async () => {
    render(<CloudDialog />)
    press(CLOUD_LABELS.signOut)
    await waitFor(() => expect(account.signOut).toHaveBeenCalledWith('taro'))
    expect(screen.getByRole('button', { name: CLOUD_LABELS.signIn })).toBeInTheDocument()
  })
})

describe('止まっている印', () => {
  const mark = () => screen.queryByRole('status')

  it('期限が切れたら、その場からサインインし直せる', async () => {
    render(<CloudIndicator />)
    expect(mark()).toBeNull()
    act(() => useCanvasStore.setState({ cloudProblem: 'expired' }))
    expect(mark()).toHaveTextContent(CLOUD_PROBLEM_LABELS.expired.title)
    press(CLOUD_LABELS.signInAgain)
    await waitForSignIn(LINK.account.name)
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
    expect(mark()).toHaveTextContent(CLOUD_PROBLEM_LABELS.full.title)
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
    expect(mark()).toHaveTextContent(CLOUD_PROBLEM_LABELS.full.title)
  })

  it('オフラインと、手元の保存の失敗では出さない', () => {
    render(<CloudIndicator />)
    act(() => useCanvasStore.setState({ cloudProblem: 'offline' }))
    expect(mark()).toBeNull()
    act(() => useCanvasStore.setState({ cloudProblem: 'unsaved' }))
    expect(mark()).toBeNull()
  })
})
