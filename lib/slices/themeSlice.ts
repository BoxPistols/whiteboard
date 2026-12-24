import type { StateCreator } from 'zustand'
import { readItem, removeItem, writeItem } from '../dom/safeStorage'
import type { CanvasStore } from '../store'
import {
  applyTheme,
  readChosenTheme,
  readDeviceTheme,
  THEME_KEY,
  THEME_SOURCE,
  type Theme,
  type ThemeChoice,
} from './pageTheme'

// Canvas 背景のテーマ別デフォルト色。theme 切替に連動させる判定にも使う。
// テーマ系の定数なので themeSlice に集約し、store.ts からは re-export して後方互換を維持する。
export const DARK_CANVAS_BG = '#272726'
export const LIGHT_CANVAS_BG = '#f2f2f1'
// 以前の版の初期色。背景を選んでいない人のブラウザにも、明暗と組で保存されている。
// この版で同じ色を選ぶと大文字で残るため、小文字のものだけを初期色とみなす
const LEGACY_DEFAULTS: Record<Theme, string> = { dark: '#1f2937', light: '#f5f5f5' }

export const getDefaultBackground = (theme: Theme): string =>
  theme === 'dark' ? DARK_CANVAS_BG : LIGHT_CANVAS_BG

// 背景を選んでいないか。画面と反対の明るさの初期色は、ボードだけを明るく（暗く）した人が選んだ色
const isDefaultBackground = (color: string, theme: Theme): boolean =>
  !color || color.toLowerCase() === getDefaultBackground(theme)

const CANVAS_BG_KEY = 'twb-canvas-bg'

// 背景を選んでいなければ残さない。残すと、端末の明暗が変わってから開いたときに、反対の明るさの背景を選んだことになる
const saveBackground = (color: string, theme: Theme): void => {
  if (isDefaultBackground(color, theme)) removeItem(CANVAS_BG_KEY)
  else writeItem(CANVAS_BG_KEY, color)
}

// テーマ（light/dark）とキャンバス背景色のスライス。store.ts(モノリス)からの段階的分割。
export interface ThemeSlice {
  // 利用者が選んだもの
  themeChoice: ThemeChoice
  // いまの画面の明暗
  theme: Theme
  canvasBackground: string
  setThemeChoice: (choice: ThemeChoice) => void
  // 「端末に合わせる」を選んでいれば、画面を端末のいまの明暗にそろえる
  followDeviceTheme: () => void
  loadSavedTheme: () => void
  setCanvasBackground: (color: string) => void
  loadSavedCanvasBackground: () => void
}

export const createThemeSlice: StateCreator<CanvasStore, [], [], ThemeSlice> = (set, get) => {
  const switchTheme = (theme: Theme) => {
    const { theme: previous, canvasBackground } = get()
    applyTheme(theme, getDefaultBackground(theme))
    // 背景を選んでいなければ、明暗と一緒に変える
    const isDefault = isDefaultBackground(canvasBackground, previous)
    const background = isDefault ? getDefaultBackground(theme) : canvasBackground
    // 別のタブで選んだばかりの背景は、まだこのタブに届いていないことがあるため、消さない
    if (isDefault && readItem(CANVAS_BG_KEY) === canvasBackground) removeItem(CANVAS_BG_KEY)
    set({ theme, canvasBackground: background })
  }

  return {
    themeChoice: 'system',
    theme: 'dark',
    canvasBackground: DARK_CANVAS_BG,
    setThemeChoice: (choice) => {
      writeItem(THEME_KEY, choice)
      set({ themeChoice: choice })
      switchTheme(choice === 'system' ? readDeviceTheme() : choice)
    },
    followDeviceTheme: () => {
      if (get().themeChoice === 'system') switchTheme(readDeviceTheme())
    },
    loadSavedTheme: () => {
      if (typeof window === 'undefined') return
      const chosen = readChosenTheme(THEME_SOURCE)
      // 以前の版を使っていた人は、この版で開いた後は見分けられないため、決めた明暗をここで残す
      if (chosen && chosen !== readItem(THEME_KEY)) writeItem(THEME_KEY, chosen)
      const theme = chosen ?? readDeviceTheme()
      applyTheme(theme, getDefaultBackground(theme))
      set({ themeChoice: chosen ?? 'system', theme })
    },
    setCanvasBackground: (color) => {
      saveBackground(color, get().theme)
      set({ canvasBackground: color })
    },
    loadSavedCanvasBackground: () => {
      const { theme } = get()
      const saved = readItem(CANVAS_BG_KEY) ?? ''
      // 選んだ色があればそれを使う。無ければ、いまのテーマの初期色に揃える
      const isDefault = isDefaultBackground(saved, theme) || saved === LEGACY_DEFAULTS[theme]
      const canvasBackground = isDefault ? getDefaultBackground(theme) : saved
      if (saved && isDefault) saveBackground(canvasBackground, theme)
      set({ canvasBackground })
    },
  }
}
