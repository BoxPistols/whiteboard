import type { StateCreator } from 'zustand'
import { readJson, writeJson } from '../dom/safeStorage'
import type { CanvasStore } from '../store'

const STORAGE_KEY = 'twb-grid-settings'

// グリッド表示/スナップ設定のスライス。store.ts(モノリス)からの段階的分割の第一弾。
export interface GridSlice {
  gridEnabled: boolean
  gridSize: number
  gridColor: string
  gridOpacity: number
  gridSnapEnabled: boolean
  toggleGrid: () => void
  setGridSize: (size: number) => void
  setGridColor: (color: string) => void
  setGridOpacity: (opacity: number) => void
  toggleGridSnap: () => void
  loadSavedGridSettings: () => void
}

type GridState = Pick<
  GridSlice,
  'gridEnabled' | 'gridSize' | 'gridColor' | 'gridOpacity' | 'gridSnapEnabled'
>

// 保存する形
interface SavedGrid {
  enabled: boolean
  size: number
  color: string
  opacity: number
  snapEnabled: boolean
}

const persistGridSettings = (state: GridState) => {
  const settings: SavedGrid = {
    enabled: state.gridEnabled,
    size: state.gridSize,
    color: state.gridColor,
    opacity: state.gridOpacity,
    snapEnabled: state.gridSnapEnabled,
  }
  writeJson(STORAGE_KEY, settings)
}

export const createGridSlice: StateCreator<CanvasStore, [], [], GridSlice> = (set, get) => ({
  gridEnabled: false,
  gridSize: 10,
  gridColor: '#888888',
  gridOpacity: 20,
  gridSnapEnabled: false,
  toggleGrid: () => {
    set({ gridEnabled: !get().gridEnabled })
    persistGridSettings(get())
  },
  setGridSize: (size) => {
    set({ gridSize: Math.max(5, Math.min(100, size)) })
    persistGridSettings(get())
  },
  setGridColor: (color) => {
    set({ gridColor: color })
    persistGridSettings(get())
  },
  setGridOpacity: (opacity) => {
    set({ gridOpacity: Math.max(5, Math.min(100, opacity)) })
    persistGridSettings(get())
  },
  toggleGridSnap: () => {
    set({ gridSnapEnabled: !get().gridSnapEnabled })
    persistGridSettings(get())
  },
  loadSavedGridSettings: () => {
    const settings = readJson(STORAGE_KEY) as Partial<SavedGrid> | null
    if (!settings) return
    set({
      gridEnabled: settings.enabled ?? false,
      gridSize: settings.size ?? 10,
      gridColor: settings.color ?? '#888888',
      gridOpacity: settings.opacity ?? 20,
      gridSnapEnabled: settings.snapEnabled ?? false,
    })
  },
})
