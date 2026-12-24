'use client'

import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import { CLOUD_LABELS, CLOUD_PROBLEM_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import type { CloudProblem } from '@/lib/sync/cloudError'

// サインインし直すと直る問題
const SIGN_IN_PROBLEMS: CloudProblem[] = ['expired', 'denied']

const TIME_FORMAT = new Intl.DateTimeFormat('ja-JP', { hour: 'numeric', minute: '2-digit' })

interface ProblemNoteProps {
  problem: CloudProblem
}

function ProblemNote({ problem }: ProblemNoteProps) {
  const { title, hint } = CLOUD_PROBLEM_LABELS[problem]
  return (
    <div role="status" className="rounded-lg bg-hover px-3 py-2">
      <p className="font-semibold">{title}</p>
      <p>{hint}</p>
    </div>
  )
}

function Introduction() {
  const problem = useCanvasStore((s) => s.cloudProblem)
  return (
    <div className="flex flex-col gap-3 text-sm">
      {problem && <ProblemNote problem={problem} />}
      <p>{CLOUD_LABELS.intro}</p>
      <p>{CLOUD_LABELS.privacy}</p>
      <p className="text-sub">{CLOUD_LABELS.session}</p>
    </div>
  )
}

interface StatusProps {
  accountName: string
}

function Status({ accountName }: StatusProps) {
  const problem = useCanvasStore((s) => s.cloudProblem)
  const isSyncing = useCanvasStore((s) => s.isCloudSyncing)
  const syncedAt = useCanvasStore((s) => s.cloudSyncedAt)
  const synced = syncedAt === null ? CLOUD_LABELS.notSyncedYet : TIME_FORMAT.format(syncedAt)
  return (
    <div className="flex flex-col gap-3 text-sm">
      {problem && <ProblemNote problem={problem} />}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        <dt className="text-sub">{CLOUD_LABELS.account}</dt>
        <dd className="[overflow-wrap:anywhere]">{accountName}</dd>
        <dt className="text-sub">{CLOUD_LABELS.syncedAt}</dt>
        <dd aria-live="polite">{isSyncing ? CLOUD_LABELS.syncing : synced}</dd>
      </dl>
      <p className="text-sub">{CLOUD_LABELS.session}</p>
      <p className="text-sub">{CLOUD_LABELS.signOutHint}</p>
    </div>
  )
}

// 自分の OneDrive との同期を、始める・確かめる・やめる
export default function CloudDialog() {
  const isShown = useCanvasStore((s) => s.showCloudDialog)
  const setIsShown = useCanvasStore((s) => s.setShowCloudDialog)
  const link = useCanvasStore((s) => s.cloudLink)
  const problem = useCanvasStore((s) => s.cloudProblem)
  const isSigningIn = useCanvasStore((s) => s.isCloudSigningIn)
  const isSyncing = useCanvasStore((s) => s.isCloudSyncing)
  const signIn = useCanvasStore((s) => s.signInToCloud)
  const signOut = useCanvasStore((s) => s.signOutOfCloud)
  const sync = useCanvasStore((s) => s.syncCloud)
  if (!isShown) return null

  const account = link?.isActive ? link.account : null
  const needsSignIn = !account || isSigningIn || (!!problem && SIGN_IN_PROBLEMS.includes(problem))
  const signInLabel = account ? CLOUD_LABELS.signInAgain : CLOUD_LABELS.signIn
  return (
    <Dialog
      title={CLOUD_LABELS.title}
      className="max-w-lg"
      onClose={() => setIsShown(false)}
      footer={
        <>
          {account && (
            <Button variant="ghost" className="mr-auto" onClick={() => void signOut()}>
              {CLOUD_LABELS.signOut}
            </Button>
          )}
          {needsSignIn ? (
            <Button variant="primary" disabled={isSigningIn} onClick={() => void signIn()}>
              {isSigningIn ? CLOUD_LABELS.signingIn : signInLabel}
            </Button>
          ) : (
            <Button variant="primary" disabled={isSyncing} onClick={() => void sync()}>
              {CLOUD_LABELS.syncNow}
            </Button>
          )}
        </>
      }
    >
      {account ? <Status accountName={account.name} /> : <Introduction />}
    </Dialog>
  )
}
