import { useEffect } from 'react'
import { isCloudActive } from '@/lib/slices/cloudSlice'
import { useCanvasStore } from '@/lib/store'
import type { CloudErrorKind } from '@/lib/sync/cloudError'
import { CLOUD_LINK_KEY } from '@/lib/sync/cloudLink'

// 描く手が止まってから送る。描き続けていても、この時間までには送る
const QUIET_MS = 5_000
const MAX_WAIT_MS = 30_000
// ほかの端末の変更を確かめる間隔。画面を見ている間だけ
const POLL_MS = 30_000
// できなかったときに、次に試すまでの時間
const DEFAULT_RETRY_MS = 60_000
const RETRY_MS: Partial<Record<CloudErrorKind, number>> = {
  postponed: 1_000,
  offline: POLL_MS,
  // 足りないファイルが届くのを待つ
  partial: POLL_MS,
  // 利用者がサインインや許可をし直すか、画面を開き直すまで続けられない
  expired: Infinity,
  newer: Infinity,
}

// 合わせる時機を決めて、繰り返す。返り値で止める
const startSchedule = (): (() => void) => {
  const { getState, subscribe } = useCanvasStore
  let timer: ReturnType<typeof setTimeout> | undefined
  let isStopped = false
  let isRunning = false
  // まだ送っていない変更の、最初と最後の時刻
  let changedFrom: number | null = null
  let changedAt = 0
  // これより前には試さない
  let waitUntil = 0

  const plan = (at: number) => {
    clearTimeout(timer)
    const time = Math.max(at, waitUntil)
    if (isStopped || isRunning || time === Infinity) return
    timer = setTimeout(() => void run(), Math.max(0, time - Date.now()))
  }
  const planNext = () => {
    if (changedFrom !== null) plan(Math.min(changedAt + QUIET_MS, changedFrom + MAX_WAIT_MS))
    else if (document.visibilityState === 'visible') plan(Date.now() + POLL_MS)
    else clearTimeout(timer)
  }
  const run = async () => {
    isRunning = true
    const pending = changedFrom
    changedFrom = null
    const error = await getState().syncCloud()
    isRunning = false
    if (!error) {
      waitUntil = 0
      planNext()
      return
    }
    const now = Date.now()
    changedFrom = pending ?? changedFrom ?? now
    waitUntil = now + (error.retryAfterMs ?? RETRY_MS[error.kind] ?? DEFAULT_RETRY_MS)
    plan(waitUntil)
  }

  const unsubscribe = subscribe((state, previous) => {
    const isChanged =
      state.pages !== previous.pages ||
      state.components !== previous.components ||
      state.tokensData !== previous.tokensData
    if (isChanged) {
      changedAt = Date.now()
      changedFrom ??= changedAt
    }
    // 「今すぐ同期」や、フォルダの許可などで、ここを通らずに終えたときも、待つのをやめて続ける
    const isSynced =
      state.cloudSyncedAt !== previous.cloudSyncedAt ||
      (waitUntil === Infinity && state.cloudProblem !== previous.cloudProblem)
    if (isSynced) waitUntil = 0
    // やり直すのを待っている間は、描き足しても、試す時刻を変えない
    if (isSynced || (isChanged && waitUntil <= Date.now())) planNext()
  })
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      // 別のタブでサインインし直していることがある
      if (waitUntil === Infinity) waitUntil = 0
      plan(Date.now())
    } else if (changedFrom !== null) plan(Date.now())
    else clearTimeout(timer)
  }
  const handleOnline = () => {
    waitUntil = 0
    plan(Date.now())
  }
  document.addEventListener('visibilitychange', handleVisibility)
  window.addEventListener('online', handleOnline)
  plan(Date.now())

  return () => {
    isStopped = true
    clearTimeout(timer)
    unsubscribe()
    document.removeEventListener('visibilitychange', handleVisibility)
    window.removeEventListener('online', handleOnline)
  }
}

// 自分のクラウドとの同期を、裏で続ける
export const useCloudSync = () => {
  const linkId = useCanvasStore((s) => (isCloudActive(s) ? s.cloudLink?.id : null))

  useEffect(() => {
    const { startCloud, reloadCloudLink } = useCanvasStore.getState()
    void startCloud()
    const handleStorage = ({ key }: StorageEvent) => {
      if (key === CLOUD_LINK_KEY || key === null) reloadCloudLink()
    }
    // サインインの画面から、戻るボタンで戻ってきたとき
    const handleShow = ({ persisted }: PageTransitionEvent) => {
      if (persisted) useCanvasStore.setState({ isCloudConnecting: false })
    }
    window.addEventListener('storage', handleStorage)
    window.addEventListener('pageshow', handleShow)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('pageshow', handleShow)
    }
  }, [])

  useEffect(() => {
    if (linkId) return startSchedule()
  }, [linkId])
}
