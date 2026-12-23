'use client'

import { useEffect, useState } from 'react'
import { XIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { LOAD_LABELS, PANEL_LABELS, SAVE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

// 保存や読み込みに失敗したときだけ、画面の上に知らせる
export default function SaveIndicator() {
  const saveError = useCanvasStore((s) => s.saveError)
  const loadNotice = useCanvasStore((s) => s.loadNotice)
  const setLoadNotice = useCanvasStore((s) => s.setLoadNotice)
  const [isErrorClosed, setIsErrorClosed] = useState(false)

  // 閉じたあとでも、新しく失敗したらもう一度知らせる
  useEffect(() => setIsErrorClosed(false), [saveError])

  const hasSaveError = saveError !== null && !isErrorClosed
  const label = hasSaveError ? SAVE_LABELS[saveError] : loadNotice && LOAD_LABELS[loadNotice]
  if (!label) return null
  return (
    <div
      role="alert"
      className={`fixed left-1/2 top-16 z-[80] flex w-[min(420px,calc(100vw-16px))] -translate-x-1/2 items-start gap-2 rounded-lg py-2 pl-4 pr-2 ${FLOATING_CLASS}`}
    >
      <div className="min-w-0 flex-1 py-1 text-sm">
        <p className="font-semibold text-danger">{label.title}</p>
        <p>{label.hint}</p>
      </div>
      <IconButton
        label={PANEL_LABELS.close}
        hasTip={false}
        onClick={() => (hasSaveError ? setIsErrorClosed(true) : setLoadNotice(null))}
      >
        <XIcon />
      </IconButton>
    </div>
  )
}
