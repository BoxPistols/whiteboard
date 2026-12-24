'use client'

import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon } from '@/components/icons'
import { useDismiss } from '@/hooks/useDismiss'
import { useFloating } from '@/hooks/useFloating'
import { useMenuFocus } from '@/hooks/useMenuFocus'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'
import { moveFocusByKey } from '@/lib/dom/focus'
import type { AnchorRect, Placement } from '@/lib/dom/placement'
import { COLOR_EDGE_CLASS, FLOATING_CLASS } from './styles'

export interface MenuItem {
  id: string
  label: string
  shortcut?: string
  // 同じ名前の項目を見分けるために、右に小さく添える言葉
  detail?: string
  isDanger?: boolean
  isDisabled?: boolean
  // オン・オフのある項目の状態
  isChecked?: boolean
  // 同じまとまりの中から、1つだけを選ぶ項目
  isRadio?: boolean
  // 名前の前に見せる色
  color?: string
}

interface MenuProps extends Partial<Placement> {
  label: string
  // 区切り線で分けるまとまりごとの項目
  groups: MenuItem[][]
  // いちばん下に添える、押せない一言
  note?: string
  // 開く場所。押した位置か、元になったボタンか、隠さずにそばへ開きたい範囲
  at: { x: number; y: number } | HTMLElement | AnchorRect
  onSelect: (id: string) => void
  onClose: () => void
}

const roleOf = ({ isChecked, isRadio }: MenuItem) => {
  if (isRadio) return 'menuitemradio'
  return isChecked === undefined ? 'menuitem' : 'menuitemcheckbox'
}

// 使えない項目は飛ばす
const ITEM = '[role^="menuitem"]:not(:disabled)'

const rectOf = (at: MenuProps['at']): AnchorRect => {
  if (at instanceof HTMLElement) return at.getBoundingClientRect()
  return 'left' in at ? at : { left: at.x, right: at.x, top: at.y, bottom: at.y }
}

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
  const target = !opener && 'left' in at ? at : null
  const style = useFloating(ref, () => rectOf(at), {
    side,
    align,
    gap: opener || target ? 6 : 0,
    getAvoid: () => target,
  })
  useDismiss(ref, onClose, opener)
  const noteId = useId()
  useMenuFocus(ref, onClose)
  const hasChecks = groups.flat().some((item) => item.isChecked !== undefined)

  // 開いている間のキー操作は、背後のボードに届けない
  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    e.stopPropagation()
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      onClose()
      return
    }
    const items = e.currentTarget.querySelectorAll<HTMLElement>(ITEM)
    moveFocusByKey(e, [...items], ['ArrowUp', 'ArrowDown'])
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
      className={`fixed z-[70] max-h-[calc(100dvh-16px)] min-w-[13rem] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg p-1 outline-none ${FLOATING_CLASS}`}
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
              role={roleOf(item)}
              aria-checked={item.isChecked}
              disabled={item.isDisabled}
              onClick={(e) => {
                e.stopPropagation()
                onClose()
                onSelect(item.id)
              }}
              className={`flex min-h-8 w-full items-center gap-2 rounded px-2 text-left text-sm focus-visible:-outline-offset-2 focus-visible:bg-hover enabled:hover:bg-hover disabled:opacity-45 touch:min-h-11 ${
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
                  className={`h-4 w-4 flex-shrink-0 rounded-full ${COLOR_EDGE_CLASS}`}
                  style={{ backgroundColor: item.color }}
                />
              )}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.detail && (
                <span className="max-w-[40%] flex-shrink-0 truncate text-xs text-sub">
                  {item.detail}
                </span>
              )}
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
