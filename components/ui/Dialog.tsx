'use client'

import { useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { XIcon } from '@/components/icons'
import { useModalA11y } from '@/hooks/useModalA11y'
import { PANEL_LABELS } from '@/lib/editor/labels'
import IconButton from './IconButton'

interface DialogProps {
  title: string
  onClose: () => void
  // 見出しの下に固定する部分（タブなど）
  header?: ReactNode
  // 下端に固定する部分（ボタンなど）
  footer?: ReactNode
  className?: string
  children: ReactNode
}

// ボードの操作を止めて開く画面。狭い端末では画面いっぱいに出す。
// 開いている間は store の表示フラグを立てておくこと（lib/editor/modals.ts がキー操作を止める）
export default function Dialog({
  title,
  onClose,
  header,
  footer,
  className = 'max-w-3xl',
  children,
}: DialogProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const isBackdropPressed = useRef(false)
  useModalA11y(onClose, panelRef)

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 sm:p-4"
      // 中の文字をなぞって外で離しても閉じないよう、押した場所も背景だったときだけ閉じる
      onMouseDown={(e) => {
        isBackdropPressed.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && isBackdropPressed.current) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`flex h-dvh w-full flex-col overflow-hidden bg-panel text-ink shadow-float outline-none sm:h-auto sm:max-h-[85dvh] sm:rounded-xl ${className}`}
      >
        <div className="flex flex-shrink-0 items-center justify-between gap-2 py-2 pl-4 pr-2">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          <IconButton label={PANEL_LABELS.close} hasTip={false} onClick={onClose}>
            <XIcon />
          </IconButton>
        </div>
        {header}
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-line p-4">{children}</div>
        {footer && (
          <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
