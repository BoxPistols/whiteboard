'use client'

import { useState } from 'react'
import { XIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import IconButton from '@/components/ui/IconButton'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { CLOUD_LABELS, CLOUD_PROBLEM_LABELS, PANEL_LABELS } from '@/lib/editor/labels'
import { isCloudActive } from '@/lib/slices/cloudSlice'
import { useCanvasStore } from '@/lib/store'
import type { CloudProblem } from '@/lib/sync/cloudError'

// オフラインはつながれば直り、手元の保存の失敗は SaveIndicator が知らせる
const QUIET_PROBLEMS: CloudProblem[] = ['offline', 'unsaved']

// 同期が止まっている印。描いたものは手元に保存できているため、続けて描きたいときは消せるようにする
export default function CloudIndicator() {
  const problem = useCanvasStore((s) => (isCloudActive(s) ? s.cloudProblem : null))
  const isDialogShown = useCanvasStore((s) => s.showCloudDialog)
  const setIsDialogShown = useCanvasStore((s) => s.setShowCloudDialog)
  const isSigningIn = useCanvasStore((s) => s.isCloudSigningIn)
  const signIn = useCanvasStore((s) => s.signInToCloud)
  const [closed, setClosed] = useState<CloudProblem | null>(null)
  const isQuiet = !!problem && QUIET_PROBLEMS.includes(problem)
  // 直った後や、別の理由になった後に、また同じことが起きたら知らせる。
  // つながらない間は、直ったかどうかが分からないため、消したままにする
  if (closed && closed !== problem && !isQuiet) setClosed(null)
  if (!problem || problem === closed || isQuiet || isDialogShown) {
    return null
  }

  return (
    <div
      role="status"
      className={`pointer-events-auto flex max-w-full flex-wrap items-center justify-end rounded-lg p-1 pl-3 text-sm ${FLOATING_CLASS}`}
    >
      <span className="mr-auto py-1">{CLOUD_PROBLEM_LABELS[problem].title}</span>
      {/* 収まらない幅では、閉じるボタンだけが次の行に残らないよう、まとめて折り返す */}
      <div className="flex shrink-0 items-center">
        {problem === 'expired' ? (
          <Button variant="link" disabled={isSigningIn} onClick={() => void signIn()}>
            {isSigningIn ? CLOUD_LABELS.signingIn : CLOUD_LABELS.signInAgain}
          </Button>
        ) : (
          <Button variant="link" onClick={() => setIsDialogShown(true)}>
            {CLOUD_LABELS.showDetail}
          </Button>
        )}
        <IconButton label={PANEL_LABELS.close} hasTip={false} onClick={() => setClosed(problem)}>
          <XIcon />
        </IconButton>
      </div>
    </div>
  )
}
