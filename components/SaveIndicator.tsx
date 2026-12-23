'use client'

import { useEffect, useState } from 'react'
import { XIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { PANEL_LABELS, SAVE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

// 保存に失敗したときだけ、画面の上に知らせる
export default function SaveIndicator() {
  const saveStatus = useCanvasStore((s) => s.saveStatus)
  const saveError = useCanvasStore((s) => s.saveError)
  const [isClosed, setIsClosed] = useState(false)

  // 閉じたあとでも、新しく失敗したらもう一度知らせる
  useEffect(() => setIsClosed(false), [saveError])

  if (isClosed || saveStatus !== 'error') return null
  return (
    <div
      role="alert"
      className={`fixed left-1/2 top-16 z-[80] flex w-[min(420px,calc(100vw-16px))] -translate-x-1/2 items-start gap-2 rounded-lg py-2 pl-4 pr-2 ${FLOATING_CLASS}`}
    >
      <div className="min-w-0 flex-1 py-1 text-sm">
        <p className="font-semibold text-danger">{SAVE_LABELS.failed}</p>
        <p>{saveError || SAVE_LABELS.failedHint}</p>
      </div>
      <IconButton label={PANEL_LABELS.close} hasTip={false} onClick={() => setIsClosed(true)}>
        <XIcon />
      </IconButton>
    </div>
  )
}
