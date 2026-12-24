import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCloudSync } from '@/hooks/useCloudSync'
import { useCanvasStore } from '@/lib/store'
import { CloudError } from '@/lib/sync/cloudError'
import { CLOUD_LINK_KEY, type CloudLink } from '@/lib/sync/cloudLink'

vi.mock('@/lib/sync/oneDriveAccount', () => ({
  isOneDriveEnabled: true,
  isReturningFromSignIn: () => false,
  createTokenGetter: vi.fn(),
}))

const LINK: CloudLink = {
  id: 'link',
  account: { place: 'oneDrive', id: 'taro', name: 'taro@example.com' },
  isActive: true,
}
const store = () => useCanvasStore.getState()
const { syncCloud: originalSync } = store()
const syncCloud = vi.fn<typeof originalSync>()

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const change = () => act(() => useCanvasStore.setState({ pages: [...store().pages] }))
const setVisibility = (state: DocumentVisibilityState) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
}
// 始めてすぐの1回を済ませる
const start = async () => {
  const view = renderHook(() => useCloudSync())
  await wait(0)
  expect(syncCloud).toHaveBeenCalledTimes(1)
  syncCloud.mockClear()
  return view
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.setItem(CLOUD_LINK_KEY, JSON.stringify(LINK))
  syncCloud.mockReset().mockResolvedValue(null)
  useCanvasStore.setState({ syncCloud, cloudLink: null, cloudSyncedAt: null })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
  useCanvasStore.setState({ syncCloud: originalSync, cloudLink: null })
})

describe('合わせる時機', () => {
  it('つないでいなければ、何もしない', async () => {
    localStorage.clear()
    renderHook(() => useCloudSync())
    change()
    await wait(120_000)
    expect(syncCloud).not.toHaveBeenCalled()
  })

  it('描く手が止まってから5秒で送る', async () => {
    await start()
    change()
    await wait(4_000)
    change()
    await wait(4_900)
    expect(syncCloud).not.toHaveBeenCalled()
    await wait(200)
    expect(syncCloud).toHaveBeenCalledTimes(1)
  })

  it('描き続けていても、30秒までには送る', async () => {
    await start()
    for (let i = 0; i < 29; i += 1) {
      change()
      await wait(1_000)
    }
    expect(syncCloud).not.toHaveBeenCalled()
    change()
    await wait(1_000)
    expect(syncCloud).toHaveBeenCalledTimes(1)
  })

  it('何も変えなければ、画面を見ている間だけ、30秒おきに確かめる', async () => {
    await start()
    await wait(60_000)
    expect(syncCloud).toHaveBeenCalledTimes(2)
    setVisibility('hidden')
    await wait(120_000)
    expect(syncCloud).toHaveBeenCalledTimes(2)
    setVisibility('visible')
    await wait(0)
    expect(syncCloud).toHaveBeenCalledTimes(3)
  })

  it('送っていない変更があれば、画面を隠したときに待たずに送る', async () => {
    await start()
    change()
    setVisibility('hidden')
    await wait(0)
    expect(syncCloud).toHaveBeenCalledTimes(1)
  })

  it('同期をやめたら止まる', async () => {
    await start()
    change()
    act(() => useCanvasStore.setState({ cloudLink: { ...LINK, isActive: false } }))
    await wait(120_000)
    expect(syncCloud).not.toHaveBeenCalled()
  })
})

describe('できなかったとき', () => {
  it('操作の途中なら、すぐにやり直す', async () => {
    await start()
    syncCloud.mockResolvedValueOnce(new CloudError('postponed'))
    change()
    await wait(5_000)
    expect(syncCloud).toHaveBeenCalledTimes(1)
    await wait(1_000)
    expect(syncCloud).toHaveBeenCalledTimes(2)
  })

  it('開いてすぐ、ボードの準備ができていないときは、準備ができしだい合わせる', async () => {
    syncCloud.mockResolvedValueOnce(new CloudError('postponed'))
    await start()
    change()
    await wait(1_000)
    expect(syncCloud).toHaveBeenCalledTimes(1)
  })

  it('待つように言われた時間は、描いていても待つ', async () => {
    await start()
    syncCloud.mockResolvedValueOnce(new CloudError('postponed', 50_000))
    change()
    await wait(5_000)
    change()
    await wait(49_000)
    expect(syncCloud).toHaveBeenCalledTimes(1)
    await wait(1_000)
    expect(syncCloud).toHaveBeenCalledTimes(2)
  })

  it('オフラインなら、つながったときにすぐ送る', async () => {
    await start()
    syncCloud.mockResolvedValueOnce(new CloudError('offline'))
    change()
    await wait(5_000)
    act(() => void window.dispatchEvent(new Event('online')))
    await wait(0)
    expect(syncCloud).toHaveBeenCalledTimes(2)
  })

  it('期限が切れたら止まり、画面に戻ったときに確かめ直す', async () => {
    await start()
    syncCloud.mockResolvedValue(new CloudError('expired'))
    change()
    await wait(5_000)
    change()
    await wait(600_000)
    expect(syncCloud).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await wait(0)
    expect(syncCloud).toHaveBeenCalledTimes(2)
  })

  it('「今すぐ同期」で直ったら、また続ける', async () => {
    await start()
    syncCloud.mockResolvedValueOnce(new CloudError('newer'))
    change()
    await wait(5_000)
    await wait(60_000)
    expect(syncCloud).toHaveBeenCalledTimes(1)
    act(() => useCanvasStore.setState({ cloudSyncedAt: 1 }))
    await wait(0)
    expect(syncCloud).toHaveBeenCalledTimes(2)
  })

  it('フォルダを許可した後に別の理由で止まっても、待つのをやめて続ける', async () => {
    await start()
    useCanvasStore.setState({ cloudProblem: 'expired' })
    syncCloud.mockResolvedValueOnce(new CloudError('expired'))
    change()
    await wait(65_000)
    expect(syncCloud).toHaveBeenCalledTimes(1)
    act(() => useCanvasStore.setState({ cloudProblem: 'failed' }))
    await wait(0)
    expect(syncCloud).toHaveBeenCalledTimes(2)
  })
})

it('別のタブでつないだり、やめたりしたら合わせる', async () => {
  await start()
  localStorage.setItem(CLOUD_LINK_KEY, JSON.stringify({ ...LINK, isActive: false }))
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: CLOUD_LINK_KEY })))
  expect(store().cloudLink?.isActive).toBe(false)
})
