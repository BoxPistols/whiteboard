import type { StateCreator } from 'zustand'
import type { ShortcutConfig, ShortcutModifiers } from '@/types'
import { readJson, removeItem, writeJson } from '../dom/safeStorage'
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

const isCustomKey = (raw: unknown): raw is CustomKey => {
  const { id, customKey, modifiers } = (raw ?? {}) as Partial<CustomKey>
  return !!id && !!customKey && !!modifiers
}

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

    writeJson(STORAGE_KEY, customKeysOf(shortcuts))
    set({ shortcuts })
  },
  resetShortcuts: () => {
    removeItem(STORAGE_KEY)
    set({ shortcuts: DEFAULT_SHORTCUTS })
  },
  loadSavedShortcuts: () => {
    const saved = readJson(STORAGE_KEY)
    if (Array.isArray(saved)) set({ shortcuts: applyCustomKeys(saved.filter(isCustomKey)) })
  },
})
