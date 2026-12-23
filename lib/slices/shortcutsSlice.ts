import type { StateCreator } from 'zustand'
import type { ShortcutConfig, ShortcutModifiers } from '@/types'
import { applyCustomKeys, DEFAULT_SHORTCUTS, type CustomKey } from '../shortcuts'
import type { CanvasStore } from '../store'

const STORAGE_KEY = 'twb-shortcuts'

// ショートカット設定/モーダル表示のスライス。store.ts(モノリス)からの段階的分割。
export interface ShortcutsSlice {
  shortcuts: ShortcutConfig[]
  showShortcutsModal: boolean
  setShowShortcutsModal: (show: boolean) => void
  updateShortcut: (id: string, newKey: string, modifiers: ShortcutModifiers) => void
  resetShortcuts: () => void
  loadSavedShortcuts: () => void
}

// 変えてあるキーだけを取り出す（保存する形）
const customKeysOf = (shortcuts: ShortcutConfig[]): CustomKey[] =>
  shortcuts.flatMap(({ id, customKey, modifiers }) =>
    customKey ? [{ id, customKey, modifiers }] : []
  )

export const createShortcutsSlice: StateCreator<CanvasStore, [], [], ShortcutsSlice> = (
  set,
  get
) => ({
  shortcuts: DEFAULT_SHORTCUTS,
  showShortcutsModal: false,
  setShowShortcutsModal: (show) => set({ showShortcutsModal: show }),
  updateShortcut: (id, newKey, modifiers) => {
    const others = customKeysOf(get().shortcuts).filter((custom) => custom.id !== id)
    const shortcuts = applyCustomKeys([...others, { id, customKey: newKey, modifiers }])

    // localStorageに保存
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(customKeysOf(shortcuts)))
      } catch (e) {
        console.error('Failed to save shortcuts:', e)
      }
    }

    set({ shortcuts })
  },
  resetShortcuts: () => {
    // localStorageからカスタムショートカットを削除
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch (e) {
        console.error('Failed to remove shortcuts:', e)
      }
    }

    // デフォルトに戻す
    set({ shortcuts: DEFAULT_SHORTCUTS })
  },
  loadSavedShortcuts: () => {
    if (typeof window === 'undefined') return

    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) set({ shortcuts: applyCustomKeys(JSON.parse(saved) as CustomKey[]) })
    } catch (e) {
      console.error('Failed to load shortcuts:', e)
    }
  },
})
