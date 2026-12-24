'use client'

import { useRef } from 'react'
import { flushSync } from 'react-dom'
import { CheckIcon, EditIcon, GripIcon, TrashIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import TextInput from '@/components/ui/TextInput'
import { PAGE_ROW_ATTRIBUTE } from '@/hooks/pages/usePageDrag'
import { useRenaming } from '@/hooks/useRenaming'
import { DRAG_GRIP_ATTRIBUTE } from '@/lib/dom/dragGesture'
import { isTypingTarget, keepBoardFocus } from '@/lib/dom/focus'
import { RENAME_KEY } from '@/lib/dom/keys'
import { focusNeighbor } from '@/lib/dom/focusReturn'
import { PAGE_LABELS, quote } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

const REMOVE_KEYS = new Set(['Delete', 'Backspace'])
const MOVE_STEPS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 }
const KEY_SHORTCUTS = 'Alt+ArrowUp Alt+ArrowDown F2 Delete'

export type DropSide = 'above' | 'below'

interface PageRowProps {
  id: string
  name: string
  isCurrent: boolean
  index: number
  // 最後の1枚は、消すことも並べ替えることもできない
  isOnly: boolean
  isDragged: boolean
  // ドラッグしているページが、この行の上か下に入るとき
  drop: DropSide | null
  // 続けて2回押したときは true を返す
  onSelect: (id: string, isByKey: boolean) => boolean
}

// ページ1枚分の行。押すとそのページへ移り、続けて2回押すと名前を変えられる。
// 並べ替えは、ドラッグか Alt+↑↓ で行う
export default function PageRow({
  id,
  name,
  isCurrent,
  index,
  isOnly,
  isDragged,
  drop,
  onSelect,
}: PageRowProps) {
  const { removePage, renamePage, movePage } = useCanvasStore.getState()
  const rowRef = useRef<HTMLLIElement>(null)
  const renameRef = useRef<HTMLButtonElement>(null)
  const { renamingId, startRenaming, endRenaming } = useRenaming(() => renameRef.current?.focus())

  const remove = (e: React.UIEvent) => {
    if (!window.confirm(`${quote(name)}${PAGE_LABELS.removeConfirm}`)) return
    // キーで押したときの detail は 0
    if (e.detail === 0) focusNeighbor(rowRef.current, 'button')
    removePage(id)
  }
  const moveBy = (step: number) => {
    const focused = document.activeElement as HTMLElement | null
    // 行を入れ替えるとフォーカスが外れるため、続けて動かせるように戻す
    flushSync(() => movePage(id, index + step))
    focused?.focus()
    rowRef.current?.scrollIntoView({ block: 'nearest' })
  }
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isTypingTarget(e.target)) return
    const step = e.altKey ? MOVE_STEPS[e.key] : undefined
    if (step === undefined && e.key !== RENAME_KEY && !REMOVE_KEYS.has(e.key)) return
    // 行にいるときは、ボードで選んでいる要素ではなく、ページを動かしたり消したりする
    e.preventDefault()
    if (step !== undefined) moveBy(step)
    else if (e.key === RENAME_KEY) startRenaming(id, true)
    else if (!isOnly) remove(e)
  }

  return (
    <li
      ref={rowRef}
      onKeyDown={handleKeyDown}
      {...{ [PAGE_ROW_ATTRIBUTE]: id }}
      className={`group/page relative flex min-h-8 items-center gap-0.5 rounded hover:bg-hover touch:min-h-11 ${
        isDragged ? 'opacity-50' : ''
      }`}
    >
      {drop && (
        <span
          className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-accent ${
            drop === 'above' ? 'top-0' : 'bottom-0'
          }`}
        />
      )}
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
            aria-keyshortcuts={KEY_SHORTCUTS}
            onMouseDown={keepBoardFocus}
            // キーで押したときの detail は 0
            onClick={(e) => {
              if (onSelect(id, e.detail === 0)) startRenaming(id, false)
            }}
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
            {!isOnly && (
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
          {!isOnly && (
            <span
              aria-hidden="true"
              {...{ [DRAG_GRIP_ATTRIBUTE]: '' }}
              className="hidden h-11 w-11 flex-shrink-0 touch-none items-center justify-center text-sub touch:flex"
            >
              <GripIcon size={16} />
            </span>
          )}
        </>
      )}
    </li>
  )
}
