'use client'

import { useEffect, useState } from 'react'
import Button from '@/components/ui/Button'
import { CRASH_LABELS } from '@/lib/editor/labels'
import { keepUnsaved, onSaveStatusChange } from '@/lib/storage'

// 画面の表示で例外が起きたときに、代わりに出す案内。
// サーバーでも読み込まれるため、fabric を含むストアは使わない
export default function ErrorPage() {
  const [isKept, setIsKept] = useState(true)

  // 例外で画面が外れるときに始めた保存は、この画面が出た後に終わる
  useEffect(() => {
    const check = () => setIsKept(keepUnsaved())
    check()
    return onSaveStatusChange(check)
  }, [])

  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-4 bg-board px-6 text-center text-ink">
      <div role="alert">
        <h1 className="text-base font-semibold">{CRASH_LABELS.title}</h1>
        <p className="mt-1 text-sm text-sub">
          {isKept ? CRASH_LABELS.kept : CRASH_LABELS.partlyKept}
        </p>
      </div>
      <Button variant="primary" onClick={() => window.location.reload()}>
        {CRASH_LABELS.reopen}
      </Button>
    </main>
  )
}
