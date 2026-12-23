'use client'

import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon } from '@/components/icons'
import { useDismiss } from '@/hooks/useDismiss'
import { useFloating } from '@/hooks/useFloating'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'
import type { Placement } from '@/lib/dom/placement'
import { FLOATING_CLASS } from './styles'

export interface MenuItem {
  id: string
  label: string
  shortcut?: string
  isDanger?: boolean
  isDisabled?: boolean
  // オン・オフのある項目の状態
  isChecked?: boolean
  // 名前の前に見せる色
  color?: string
}

interface MenuProps extends Partial<Placement> {
  label: string
  // 区切り線で分けるまとまりごとの項目
  groups: MenuItem[][]
  // いちばん下に添える、押せない一言
  note?: string
  // 開く場所。押した位置か、元になったボタン
  at: { x: number; y: number } | HTMLElement
  onSelect: (id: string) => void
  onClose: () => void
}

const rectOf = (at: MenuProps['at']) =>
  at instanceof HTMLElement
    ? at.getBoundingClientRect()
    : { left: at.x, right: at.x, top: at.y, bottom: at.y }

// 押した場所や、ボタンのそばに開くメニュー。
// 矢印キーで項目を移り、Enter で選び、Esc で閉じる
export default function Menu({
  label,
  groups,
  note,
  at,
  side = 'bottom',
  align = 'start',
  onSelect,
  onClose,
}: MenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const opener = at instanceof HTMLElement ? at : null
  const style = useFloating(ref, () => rectOf(at), { side, align, gap: opener ? 6 : 0 })
  useDismiss(ref, onClose, opener)
  const noteId = useId()
  const hasChecks = groups.flat().some((item) => item.isChecked !== undefined)

  useEffect(() => {
    const previous = document.activeElement
    ref.current?.focus({ preventScroll: true })
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    window.addEventListener('blur', onClose)
    return () => window.removeEventListener('blur', onClose)
  }, [onClose])

  const moveFocus = (e: React.KeyboardEvent) => {
    const items = [
      ...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? []),
    ]
    const index = items.indexOf(document.activeElement as HTMLElement)
    const last = items.length - 1
    const targets: Record<string, number> = {
      ArrowDown: index >= last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1,
      Home: 0,
      End: last,
    }
    if (!(e.key in targets)) return
    e.preventDefault()
    items[targets[e.key]]?.focus()
  }

  // 開いている間のキー操作は、背後のボードに届けない
  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      onClose()
    } else moveFocus(e)
  }

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      aria-describedby={note && noteId}
      {...{ [FLOATING_ATTRIBUTE]: '' }}
      tabIndex={-1}
      style={style}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed z-[70] max-h-[calc(100dvh-16px)] min-w-[208px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg p-1 outline-none ${FLOATING_CLASS}`}
    >
      {groups.map((items, i) => (
        <div
          key={items[0]?.id ?? i}
          role="group"
          className={i > 0 ? 'mt-1 border-t border-line pt-1' : ''}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role={item.isChecked === undefined ? 'menuitem' : 'menuitemcheckbox'}
              aria-checked={item.isChecked}
              disabled={item.isDisabled}
              onClick={(e) => {
                e.stopPropagation()
                onClose()
                onSelect(item.id)
              }}
              className={`flex min-h-8 w-full items-center gap-2 rounded px-2 text-left text-sm outline-none focus-visible:bg-hover enabled:hover:bg-hover disabled:opacity-45 touch:min-h-11 ${
                item.isDanger ? 'text-danger' : 'text-ink'
              }`}
            >
              {hasChecks && (
                <span className="w-4 flex-shrink-0">
                  {item.isChecked && <CheckIcon size={16} />}
                </span>
              )}
              {item.color && (
                <span
                  className="h-4 w-4 flex-shrink-0 rounded-full ring-1 ring-inset ring-ink/20"
                  style={{ backgroundColor: item.color }}
                />
              )}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.shortcut && (
                <kbd className="pl-4 font-sans text-xs text-sub touch:hidden">{item.shortcut}</kbd>
              )}
            </button>
          ))}
        </div>
      ))}
      {note && (
        <p id={noteId} className="mt-1 border-t border-line px-2 pb-1 pt-2 text-xs text-sub">
          {note}
        </p>
      )}
    </div>,
    document.body
  )
}
