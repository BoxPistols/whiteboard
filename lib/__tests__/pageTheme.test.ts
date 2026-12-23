import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createThemeScript, THEME_KEY } from '../slices/pageTheme'
import { DARK_CANVAS_BG, LIGHT_CANVAS_BG } from '../slices/themeSlice'
import { useCanvasStore } from '../store'

const isDark = () => document.documentElement.classList.contains('dark')
const barColors = () =>
  [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => m.content)
const setDevice = (theme: 'light' | 'dark') =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes(theme) }))

// HTML に埋め込んだときと同じく、ほかの変数が見えない所で動かす
const runScript = () =>
  new Function(createThemeScript({ light: LIGHT_CANVAS_BG, dark: DARK_CANVAS_BG }))()

beforeEach(() => {
  document.documentElement.classList.remove('dark')
  document.head.innerHTML = ''
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.classList.remove('dark')
})

describe('画面を描く前に明暗を当てるスクリプト', () => {
  it.each([
    { saved: 'dark', device: 'light', expected: true },
    { saved: 'light', device: 'dark', expected: false },
    { saved: null, device: 'dark', expected: true },
    { saved: null, device: 'light', expected: false },
    { saved: '壊れた値', device: 'dark', expected: true },
  ] as const)('保存 $saved・端末 $device', ({ saved, device, expected }) => {
    setDevice(device)
    if (saved) localStorage.setItem(THEME_KEY, saved)
    runScript()
    expect(isDark()).toBe(expected)
    expect(barColors()).toEqual([expected ? DARK_CANVAS_BG : LIGHT_CANVAS_BG])

    // 起動した後の読み込みも、同じ結果になる
    useCanvasStore.getState().loadSavedTheme()
    expect(useCanvasStore.getState().theme).toBe(expected ? 'dark' : 'light')
    expect(isDark()).toBe(expected)
  })

  it('保存を禁じられているブラウザでは、端末の設定に合わせる', () => {
    setDevice('dark')
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
    })
    runScript()
    expect(isDark()).toBe(true)
  })

  it('明暗を切り替えると、端末が画面の外側に付ける色も変わる', () => {
    setDevice('light')
    runScript()
    useCanvasStore.getState().loadSavedTheme()
    useCanvasStore.getState().toggleTheme()
    expect(barColors()).toEqual([DARK_CANVAS_BG])
  })
})
