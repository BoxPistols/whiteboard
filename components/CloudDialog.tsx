'use client'

import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import {
  CLOUD_LABELS,
  CLOUD_PLACE_LABELS,
  CLOUD_PROBLEM_LABELS,
  FILE_LABELS,
} from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import type { CloudProblem } from '@/lib/sync/cloudError'
import type { CloudAccount, CloudPlace } from '@/lib/sync/cloudTypes'
import { isFirebaseEnabled } from '@/lib/sync/firebaseClient'
import { isOneDriveEnabled } from '@/lib/sync/oneDriveAccount'
import { canPickFolder } from '@/lib/sync/pickedFolder'

// 許可かサインインをし直すと直る問題と、つなぎ直すと直る問題
const RENEWABLE_PROBLEMS: CloudProblem[] = ['expired', 'blocked']
const CONNECTABLE_PROBLEMS: CloudProblem[] = ['denied', 'gone']

const TIME_FORMAT = new Intl.DateTimeFormat('ja-JP', { hour: 'numeric', minute: '2-digit' })

// このブラウザでつなげる先。すすめる順
const findPlaces = (): CloudPlace[] => [
  ...(isFirebaseEnabled ? (['firebase'] as const) : []),
  ...(canPickFolder() ? (['folder'] as const) : []),
  ...(isOneDriveEnabled ? (['oneDrive'] as const) : []),
]

interface ProblemNoteProps {
  problem: CloudProblem
}

function ProblemNote({ problem }: ProblemNoteProps) {
  const place = useCanvasStore((s) => s.cloudPlace)
  const { title, hint } = CLOUD_PROBLEM_LABELS[place][problem]
  return (
    <div role="status" className="rounded-lg bg-hover px-3 py-2">
      <p className="font-semibold">{title}</p>
      <p>{hint}</p>
    </div>
  )
}

interface IntroductionProps {
  places: CloudPlace[]
}

function Introduction({ places }: IntroductionProps) {
  const problem = useCanvasStore((s) => s.cloudProblem)
  return (
    <div className="flex flex-col gap-6 text-sm">
      {problem && <ProblemNote problem={problem} />}
      {places.map((place) => {
        const { name, intro, privacy, note, session } = CLOUD_PLACE_LABELS[place]
        return (
          <section key={place} className="flex flex-col gap-3">
            {places.length > 1 && <h3 className="font-semibold">{name}</h3>}
            <p>{intro}</p>
            <p>{privacy}</p>
            {note && <p>{note}</p>}
            <p className="text-sub">{session}</p>
          </section>
        )
      })}
    </div>
  )
}

function Unavailable() {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>{CLOUD_LABELS.unavailable}</p>
      <p>{CLOUD_LABELS.unavailableHint(FILE_LABELS.exportJson, FILE_LABELS.importJson)}</p>
    </div>
  )
}

interface StatusProps {
  account: CloudAccount
}

function Status({ account: { place, name } }: StatusProps) {
  const problem = useCanvasStore((s) => s.cloudProblem)
  const isSyncing = useCanvasStore((s) => s.isCloudSyncing)
  const syncedAt = useCanvasStore((s) => s.cloudSyncedAt)
  const synced = syncedAt === null ? CLOUD_LABELS.notSyncedYet : TIME_FORMAT.format(syncedAt)
  const { account, session, stopHint } = CLOUD_PLACE_LABELS[place]
  return (
    <div className="flex flex-col gap-3 text-sm">
      {problem && <ProblemNote problem={problem} />}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        <dt className="text-sub">{account}</dt>
        <dd className="[overflow-wrap:anywhere]">{name}</dd>
        <dt className="text-sub">{CLOUD_LABELS.syncedAt}</dt>
        <dd aria-live="polite">{isSyncing ? CLOUD_LABELS.syncing : synced}</dd>
      </dl>
      <p>{CLOUD_LABELS.automatic}</p>
      <p className="text-sub">{session}</p>
      <p className="text-sub">{stopHint}</p>
    </div>
  )
}

interface ConnectButtonProps {
  place: CloudPlace
  isMain: boolean
}

function ConnectButton({ place, isMain }: ConnectButtonProps) {
  const isConnecting = useCanvasStore((s) => s.isCloudConnecting)
  const connectingPlace = useCanvasStore((s) => s.cloudPlace)
  const connect = useCanvasStore((s) => s.connectCloud)
  const { connect: label, connecting } = CLOUD_PLACE_LABELS[place]
  return (
    <Button
      variant={isMain ? 'primary' : 'outline'}
      disabled={isConnecting}
      onClick={() => void connect(place)}
    >
      {isConnecting && connectingPlace === place ? connecting : label}
    </Button>
  )
}

interface StatusActionsProps {
  place: CloudPlace
}

// つないだ後にできること。止まっているときは、直すための操作を1つだけ目立たせる
function StatusActions({ place }: StatusActionsProps) {
  const problem = useCanvasStore((s) => s.cloudProblem)
  const isConnecting = useCanvasStore((s) => s.isCloudConnecting)
  const isSyncing = useCanvasStore((s) => s.isCloudSyncing)
  const connect = useCanvasStore((s) => s.connectCloud)
  const renew = useCanvasStore((s) => s.renewCloud)
  const stop = useCanvasStore((s) => s.stopCloud)
  const sync = useCanvasStore((s) => s.syncCloud)
  const labels = CLOUD_PLACE_LABELS[place]
  const needsRenewal = !!problem && RENEWABLE_PROBLEMS.includes(problem)
  const needsConnection = !!problem && CONNECTABLE_PROBLEMS.includes(problem)
  return (
    <>
      <Button variant="ghost" className="mr-auto" onClick={() => void stop()}>
        {CLOUD_LABELS.stop}
      </Button>
      {isConnecting || needsRenewal || needsConnection ? (
        <Button
          variant="primary"
          disabled={isConnecting}
          onClick={() => void (needsConnection ? connect(place) : renew())}
        >
          {isConnecting && labels.connecting}
          {!isConnecting && (needsConnection ? labels.reconnect : labels.renew)}
        </Button>
      ) : (
        <Button variant="primary" disabled={isSyncing} onClick={() => void sync()}>
          {CLOUD_LABELS.syncNow}
        </Button>
      )}
    </>
  )
}

// ほかの端末との同期を、始める・確かめる・やめる
export default function CloudDialog() {
  const isShown = useCanvasStore((s) => s.showCloudDialog)
  const setIsShown = useCanvasStore((s) => s.setShowCloudDialog)
  const link = useCanvasStore((s) => s.cloudLink)
  if (!isShown) return null

  const close = () => setIsShown(false)
  if (link?.isActive) {
    return (
      <Dialog
        title={CLOUD_LABELS.title}
        className="max-w-lg"
        onClose={close}
        footer={<StatusActions place={link.account.place} />}
      >
        <Status account={link.account} />
      </Dialog>
    )
  }
  const places = findPlaces()
  return (
    <Dialog
      title={CLOUD_LABELS.title}
      className="max-w-lg"
      onClose={close}
      footer={
        places.length > 0 &&
        [...places]
          .reverse()
          .map((place) => <ConnectButton key={place} place={place} isMain={place === places[0]} />)
      }
    >
      {places.length > 0 ? <Introduction places={places} /> : <Unavailable />}
    </Dialog>
  )
}
