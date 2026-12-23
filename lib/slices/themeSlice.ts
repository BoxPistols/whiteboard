import type { StateCreator } from 'zustand'
import { readItem, writeItem } from '../dom/safeStorage'
import type { CanvasStore } from '../store'
import {
  applyTheme,
  readChosenTheme,
  readDeviceTheme,
  THEME_KEY,
  THEME_SOURCE,
  type Theme,
} from './pageTheme'

// Canvas 背景のテーマ別デフォルト色。theme 切替に連動させる判定にも使う。
// テーマ系の定数なので themeSlice に集約し、store.ts からは re-export して後方互換を維持する。
export const DARK_CANVAS_BG = '#272726'
export const LIGHT_CANVAS_BG = '#f2f2f1'
// 以前の初期色。背景を選んでいない人のブラウザにも保存されているため、初期色として扱う
const LEGACY_DEFAULTS = ['#1f2937', '#f5f5f5']

const isDefaultBackground = (color: string): boolean =>
  !color || [DARK_CANVAS_BG, LIGHT_CANVAS_BG, ...LEGACY_DEFAULTS].includes(color.toLowerCase())

export const getDefaultBackground = (theme: Theme): string =>
  theme === 'dark' ? DARK_CANVAS_BG : LIGHT_CANVAS_BG

const CANVAS_BG_KEY = 'twb-canvas-bg'

// テーマ（light/dark）とキャンバス背景色のスライス。store.ts(モノリス)からの段階的分割。
export interface ThemeSlice {
  theme: Theme
  canvasBackground: string
  toggleTheme: () => void
  loadSavedTheme: () => void
  setCanvasBackground: (color: string) => void
  loadSavedCanvasBackground: () => void
}

export const createThemeSlice: StateCreator<CanvasStore, [], [], ThemeSlice> = (set, get) => ({
  theme: 'dark',
  canvasBackground: DARK_CANVAS_BG,
  toggleTheme: () => {
    const { theme: currentTheme, canvasBackground: currentBg } = get()
    const newTheme = currentTheme === 'light' ? 'dark' : 'light'

    if (typeof window !== 'undefined') {
      applyTheme(newTheme, getDefaultBackground(newTheme))
      writeItem(THEME_KEY, newTheme)
    }

    // カスタム色が未設定（＝どちらかのデフォルト値のまま）の場合のみ、新テーマのデフォルトへ連動
    const nextBg = getDefaultBackground(newTheme)
    if (isDefaultBackground(currentBg) && currentBg !== nextBg) {
      writeItem(CANVAS_BG_KEY, nextBg)
      set({ theme: newTheme, canvasBackground: nextBg })
      return
    }

    set({ theme: newTheme })
  },
  loadSavedTheme: () => {
    if (typeof window === 'undefined') return
    const chosen = readChosenTheme(THEME_SOURCE)
    // 以前の版を使っていた人は、この版で開いた後は見分けられないため、決めた明暗をここで残す
    if (chosen && chosen !== readItem(THEME_KEY)) writeItem(THEME_KEY, chosen)
    const theme = chosen ?? readDeviceTheme()
    applyTheme(theme, getDefaultBackground(theme))
    set({ theme })
  },
  setCanvasBackground: (color) => {
    writeItem(CANVAS_BG_KEY, color)
    set({ canvasBackground: color })
  },
  loadSavedCanvasBackground: () => {
    const saved = readItem(CANVAS_BG_KEY)
    // 選んだ色があればそれを使う。無ければ、いまのテーマの初期色に揃える
    const isCustom = !!saved && !isDefaultBackground(saved)
    set({ canvasBackground: isCustom ? saved : getDefaultBackground(get().theme) })
  },
})
