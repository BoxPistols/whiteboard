'use client'

import { useRef } from 'react'
import { CheckIcon, EditIcon, TrashIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import TextInput from '@/components/ui/TextInput'
import { useRenaming } from '@/hooks/useRenaming'
import { isTypingTarget, keepBoardFocus } from '@/lib/dom/focus'
import { focusNeighbor } from '@/lib/dom/focusReturn'
import { PAGE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

const REMOVE_KEYS = new Set(['Delete', 'Backspace'])

interface PageRowProps {
  id: string
  name: string
  isCurrent: boolean
  // 最後の1枚は消せない
  isRemovable: boolean
  onSelect: () => void
}

// ページ1枚分の行。押すとそのページへ移る。名前の変更と削除は、右端のボタンで行う
export default function PageRow({ id, name, isCurrent, isRemovable, onSelect }: PageRowProps) {
  const { removePage, renamePage } = useCanvasStore.getState()
  const rowRef = useRef<HTMLLIElement>(null)
  const renameRef = useRef<HTMLButtonElement>(null)
  const { renamingId, startRenaming, endRenaming } = useRenaming(() => renameRef.current?.focus())

  const remove = (e: React.UIEvent) => {
    if (!window.confirm(`「${name}」${PAGE_LABELS.removeConfirm}`)) return
    // キーで押したときの detail は 0
    if (e.detail === 0) focusNeighbor(rowRef.current, 'button')
    removePage(id)
  }
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!REMOVE_KEYS.has(e.key) || isTypingTarget(e.target)) return
    // 行にいるときは、ボードで選んでいる要素ではなく、ページを消す
    e.preventDefault()
    if (isRemovable) remove(e)
  }

  return (
    <li
      ref={rowRef}
      onKeyDown={handleKeyDown}
      className="group/page flex min-h-8 items-center gap-0.5 rounded hover:bg-hover touch:min-h-11"
    >
      {renamingId ? (
        <TextInput
          label={PAGE_LABELS.rename}
          value={name}
          isAutoFocus
          onCommit={(next) => {
            renamePage(id, next)
            endRenaming()
          }}
          onCancel={endRenaming}
        />
      ) : (
        <>
          <button
            type="button"
            aria-current={isCurrent ? 'page' : undefined}
            onMouseDown={keepBoardFocus}
            onClick={onSelect}
            className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch rounded px-2 text-left text-sm focus-visible:-outline-offset-2"
          >
            <span className="w-4 flex-shrink-0">{isCurrent && <CheckIcon size={16} />}</span>
            <span className="truncate">{name}</span>
          </button>
          <span className="flex opacity-0 focus-within:opacity-100 group-hover/page:opacity-100 touch:opacity-100">
            <IconButton
              ref={renameRef}
              label={PAGE_LABELS.rename}
              value={name}
              size="sm"
              tipAlign="end"
              onClick={() => startRenaming(id)}
            >
              <EditIcon size={16} />
            </IconButton>
            {isRemovable && (
              <IconButton
                label={PAGE_LABELS.remove}
                value={name}
                size="sm"
                tipAlign="end"
                onClick={remove}
              >
                <TrashIcon size={16} />
              </IconButton>
            )}
          </span>
        </>
      )}
    </li>
  )
}
