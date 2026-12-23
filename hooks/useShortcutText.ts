import { useCallback } from 'react'
import { formatShortcut } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'

interface ShortcutText {
  label: string
  keys?: string
}

// 操作の名前と、いま割り当てられているキー（利用者が変えたら、表示も変わる）
export const useShortcutText = () => {
  const shortcuts = useCanvasStore((s) => s.shortcuts)
  return useCallback(
    (action: string): ShortcutText => {
      const shortcut = shortcuts.find((s) => s.action === action)
      return shortcut
        ? { label: shortcut.label, keys: formatShortcut(shortcut) }
        : { label: action }
    },
    [shortcuts]
  )
}
