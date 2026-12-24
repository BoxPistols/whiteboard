'use client'

import { useState } from 'react'
import Button from '@/components/ui/Button'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { useTimeout } from '@/hooks/useTimeout'
import type { NoticeData } from '@/lib/slices/noticeSlice'
import { useCanvasStore } from '@/lib/store'

const DURATION_MS = 5000

interface NoticeCardProps {
  notice: NoticeData
}

function NoticeCard({ notice: { text, action, isLasting } }: NoticeCardProps) {
  const hide = useCanvasStore((s) => s.hideNotice)
  const runAction = useCanvasStore((s) => s.runNoticeAction)
  // 読んでいる間や、押そうとしている間は消さない
  const [isHeld, setIsHeld] = useState(false)
  useTimeout(hide, isHeld || isLasting ? null : DURATION_MS)

  return (
    <div
      onPointerEnter={() => setIsHeld(true)}
      onPointerLeave={() => setIsHeld(false)}
      onFocus={() => setIsHeld(true)}
      onBlur={() => setIsHeld(false)}
      className={`pointer-events-auto flex min-h-10 items-center gap-1 rounded-lg py-1 text-sm ${action ? 'pl-4 pr-1' : 'px-4'} ${FLOATING_CLASS}`}
    >
      <p className="min-w-0 py-1">{text}</p>
      {action && (
        <Button variant="link" onClick={runAction}>
          {action.label}
        </Button>
      )}
    </div>
  )
}

// 操作の結果を数秒だけ伝える。押せる操作（「戻す」など）を1つ添えられる。
// 現れたときに読み上げられるよう、知らせの無い間も置いておく
export default function Notice() {
  const notice = useCanvasStore((s) => s.notice)
  return <div role="status">{notice && <NoticeCard key={notice.id} notice={notice} />}</div>
}
