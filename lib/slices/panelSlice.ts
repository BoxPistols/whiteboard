import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../store'

export type LeftTab = 'layers' | 'assets' | 'tokens'

// 左右パネルの表示/幅のスライス。store.ts(モノリス)からの段階的分割。
export interface PanelSlice {
  showLeftPanel: boolean
  showRightPanel: boolean
  leftPanelWidth: number
  leftTab: LeftTab
  setLeftTab: (tab: LeftTab) => void
  rightPanelWidth: number
  toggleLeftPanel: () => void
  toggleRightPanel: () => void
  setLeftPanelWidth: (width: number) => void
  setRightPanelWidth: (width: number) => void
}

// パネル幅のクランプ範囲
// 「レイヤー・部品・トークン」のタブが1行に収まる幅
const LEFT_PANEL_MIN = 232
const LEFT_PANEL_MAX = 400
const RIGHT_PANEL_MIN = 250
const RIGHT_PANEL_MAX = 500

export const createPanelSlice: StateCreator<CanvasStore, [], [], PanelSlice> = (set) => ({
  // はじめはボードだけを広く見せる
  showLeftPanel: false,
  showRightPanel: false,
  leftPanelWidth: 240,
  leftTab: 'layers',
  setLeftTab: (tab) => set({ leftTab: tab }),
  rightPanelWidth: 288, // 72 * 4 = w-72
  toggleLeftPanel: () => set((state) => ({ showLeftPanel: !state.showLeftPanel })),
  toggleRightPanel: () => set((state) => ({ showRightPanel: !state.showRightPanel })),
  setLeftPanelWidth: (width) =>
    set({ leftPanelWidth: Math.max(LEFT_PANEL_MIN, Math.min(width, LEFT_PANEL_MAX)) }),
  setRightPanelWidth: (width) =>
    set({ rightPanelWidth: Math.max(RIGHT_PANEL_MIN, Math.min(width, RIGHT_PANEL_MAX)) }),
})
