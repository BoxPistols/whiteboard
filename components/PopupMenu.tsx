'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface PopupMenuItem {
  label: string
  onSelect: () => void
  danger?: boolean
  separated?: boolean
}

interface PopupMenuProps {
  label: string
  trigger: ReactNode
  items: PopupMenuItem[]
  triggerClassName: string
}

const MENU_WIDTH = 208
const ITEM_HEIGHT = 34
const MARGIN = 8

// ボタンを押すと開くメニュー。スクロール領域の中でも切れないよう画面座標で配置する
export default function PopupMenu({ label, trigger, items, triggerClassName }: PopupMenuProps) {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!position) return
    const handlePress = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setPosition(null)
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPosition(null)
    }
    document.addEventListener('mousedown', handlePress)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePress)
      document.removeEventListener('keydown', handleKey)
    }
  }, [position])

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (position) return setPosition(null)
    const rect = e.currentTarget.getBoundingClientRect()
    const height = items.length * ITEM_HEIGHT + MARGIN * 2
    setPosition({
      left: Math.max(MARGIN, Math.min(rect.left, window.innerWidth - MENU_WIDTH - MARGIN)),
      top:
        rect.bottom + height > window.innerHeight
          ? Math.max(MARGIN, rect.top - height)
          : rect.bottom + 4,
    })
  }

  return (
    <div ref={ref}>
      <button
        type="button"
        onClick={toggle}
        className={triggerClassName}
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={!!position}
      >
        {trigger}
      </button>
      {position && (
        <div
          role="menu"
          aria-label={label}
          style={{ ...position, width: MENU_WIDTH }}
          className="fixed z-[100] rounded-md border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation()
                setPosition(null)
                item.onSelect()
              }}
              className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700 ${
                item.separated ? 'mt-1 border-t border-gray-200 pt-2 dark:border-gray-700' : ''
              } ${item.danger ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
