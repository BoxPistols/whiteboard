'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface MenuItem {
  id: string
  label: string
  shortcut?: string
  isDanger?: boolean
}

interface MenuProps {
  label: string
  // 区切り線で分けるまとまりごとの項目
  groups: MenuItem[][]
  // 開く位置（画面の座標）
  x: number
  y: number
  onSelect: (id: string) => void
  onClose: () => void
}

const MARGIN = 8

// 押した場所に開くメニュー。画面の端では、切れないように位置をずらす。
// 矢印キーで項目を移り、Enter で選び、Esc で閉じる
export default function Menu({ label, groups, x, y, onSelect, onClose }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const { offsetWidth, offsetHeight } = element
    setPosition({
      left: Math.max(MARGIN, Math.min(x, window.innerWidth - offsetWidth - MARGIN)),
      top: Math.max(MARGIN, Math.min(y, window.innerHeight - offsetHeight - MARGIN)),
    })
  }, [x, y])

  useEffect(() => {
    const previous = document.activeElement
    ref.current?.focus({ preventScroll: true })
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const handlePress = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    // 指で触れたときも、キャンバスの処理より先に閉じる
    document.addEventListener('pointerdown', handlePress, true)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', handlePress, true)
      window.removeEventListener('blur', onClose)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])

  const moveFocus = (e: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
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

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={position}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[100] max-h-[calc(100dvh-16px)] min-w-[216px] overflow-y-auto rounded-lg bg-raised p-1 shadow-float outline-none"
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
              role="menuitem"
              onClick={() => {
                onClose()
                onSelect(item.id)
              }}
              className={`flex min-h-8 w-full items-center justify-between gap-6 rounded px-2 text-left text-sm outline-none hover:bg-hover focus-visible:bg-hover touch:min-h-11 ${
                item.isDanger ? 'text-danger' : 'text-ink'
              }`}
            >
              <span>{item.label}</span>
              {item.shortcut && <kbd className="font-sans text-xs text-sub">{item.shortcut}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}
