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
  setLeftPanelWidth: (width: number) => void
  setRightPanelWidth: (width: number) => void
}

// パネルの幅の範囲。左は、「レイヤー・部品・トークン」のタブが1行に収まる幅から
export const PANEL_WIDTHS = {
  left: { min: 232, max: 400 },
  right: { min: 250, max: 500 },
}
const limitWidth = (width: number, { min, max }: { min: number; max: number }): number =>
  Math.max(min, Math.min(width, max))

export const createPanelSlice: StateCreator<CanvasStore, [], [], PanelSlice> = (set) => ({
  // はじめはボードだけを広く見せる
  showLeftPanel: false,
  showRightPanel: false,
  leftPanelWidth: 240,
  leftTab: 'layers',
  setLeftTab: (tab) => set({ leftTab: tab }),
  rightPanelWidth: 288, // 72 * 4 = w-72
  setLeftPanelWidth: (width) => set({ leftPanelWidth: limitWidth(width, PANEL_WIDTHS.left) }),
  setRightPanelWidth: (width) => set({ rightPanelWidth: limitWidth(width, PANEL_WIDTHS.right) }),
})
