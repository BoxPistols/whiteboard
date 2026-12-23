import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../store'

// Canvas 背景のテーマ別デフォルト色。theme 切替に連動させる判定にも使う。
// テーマ系の定数なので themeSlice に集約し、store.ts からは re-export して後方互換を維持する。
export const DARK_CANVAS_BG = '#272726'
export const LIGHT_CANVAS_BG = '#f2f2f1'
// 以前の初期色。背景を選んでいない人のブラウザにも保存されているため、初期色として扱う
const LEGACY_DEFAULTS = ['#1f2937', '#f5f5f5']

const isDefaultBackground = (color: string): boolean =>
  !color || [DARK_CANVAS_BG, LIGHT_CANVAS_BG, ...LEGACY_DEFAULTS].includes(color.toLowerCase())

export const getDefaultBackground = (theme: 'light' | 'dark'): string =>
  theme === 'dark' ? DARK_CANVAS_BG : LIGHT_CANVAS_BG

const getPreferredTheme = (): 'light' | 'dark' =>
  window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'

const THEME_KEY = 'twb-theme'
const CANVAS_BG_KEY = 'twb-canvas-bg'

// テーマ（light/dark）とキャンバス背景色のスライス。store.ts(モノリス)からの段階的分割。
export interface ThemeSlice {
  theme: 'light' | 'dark'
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
      // Force clean then apply target to avoid stale class on hydration edge cases
      document.documentElement.classList.remove('dark')
      if (newTheme === 'dark') {
        document.documentElement.classList.add('dark')
      }
      localStorage.setItem(THEME_KEY, newTheme)
    }

    // カスタム色が未設定（＝どちらかのデフォルト値のまま）の場合のみ、新テーマのデフォルトへ連動
    const nextBg = getDefaultBackground(newTheme)
    if (isDefaultBackground(currentBg) && currentBg !== nextBg) {
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(CANVAS_BG_KEY, nextBg)
        } catch (e) {
          console.error('Failed to save canvas background:', e)
        }
      }
      set({ theme: newTheme, canvasBackground: nextBg })
      return
    }

    set({ theme: newTheme })
  },
  loadSavedTheme: () => {
    if (typeof window === 'undefined') return

    // Avoid double application: remove both then add needed
    document.documentElement.classList.remove('dark')

    // まだ選んでいなければ、端末の設定に合わせる
    const savedTheme = localStorage.getItem(THEME_KEY)
    const theme = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : getPreferredTheme()

    if (theme === 'dark') {
      document.documentElement.classList.add('dark')
    }

    set({ theme })
  },
  setCanvasBackground: (color) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(CANVAS_BG_KEY, color)
      } catch (e) {
        console.error('Failed to save canvas background:', e)
      }
    }
    set({ canvasBackground: color })
  },
  loadSavedCanvasBackground: () => {
    if (typeof window === 'undefined') return
    const saved = localStorage.getItem(CANVAS_BG_KEY)
    // 選んだ色があればそれを使う。無ければ、いまのテーマの初期色に揃える
    const isCustom = !!saved && !isDefaultBackground(saved)
    set({ canvasBackground: isCustom ? saved : getDefaultBackground(get().theme) })
  },
})
