import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LEGACY_MARK, MIGRATED_KEY, VIEWS_STORAGE_KEY } from '../dom/storageKeys'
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
    { saved: 'system', device: 'dark', expected: true },
    { saved: 'system', device: 'light', expected: false },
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
    useCanvasStore.getState().setThemeChoice('dark')
    expect(barColors()).toEqual([DARK_CANVAS_BG])
  })
})

describe('明暗を選んでいない人が開いたとき', () => {
  // 画面を描く前と、起動した後のそれぞれで、暗い画面になっているか
  const openBoard = async () => {
    runScript()
    const isDarkAtFirst = isDark()
    vi.resetModules()
    const { useCanvasStore: store } = await import('../store')
    store.getState().loadSavedTheme()
    return [isDarkAtFirst, isDark()]
  }
  // この版は、開いた後に、見ていた場所を控える
  const rememberView = () => localStorage.setItem(VIEWS_STORAGE_KEY, '{}')

  beforeEach(() => setDevice('light'))

  it('この版で初めて使う人は、何度開いても、端末の設定に合わせる', async () => {
    expect(await openBoard()).toEqual([false, false])
    expect(await openBoard()).toEqual([false, false])
    rememberView()
    expect(await openBoard()).toEqual([false, false])
    setDevice('dark')
    expect(await openBoard()).toEqual([true, true])
  })

  it('以前の版を使っていた人は、端末が明るくても、暗い画面のまま', async () => {
    localStorage.setItem(MIGRATED_KEY, LEGACY_MARK)
    expect(await openBoard()).toEqual([true, true])
    rememberView()
    expect(await openBoard()).toEqual([true, true])
  })

  it('以前の版を使っていた人も、明るくしたら、次からは明るい画面で開く', async () => {
    localStorage.setItem(MIGRATED_KEY, LEGACY_MARK)
    useCanvasStore.getState().loadSavedTheme()
    useCanvasStore.getState().setThemeChoice('light')
    expect(await openBoard()).toEqual([false, false])
  })

  it('以前の版を使っていた人も、端末に合わせる方を選んだら、次からは端末の設定に合わせる', async () => {
    localStorage.setItem(MIGRATED_KEY, LEGACY_MARK)
    useCanvasStore.getState().loadSavedTheme()
    expect(useCanvasStore.getState().themeChoice).toBe('dark')
    useCanvasStore.getState().setThemeChoice('system')
    expect(await openBoard()).toEqual([false, false])
    setDevice('dark')
    expect(await openBoard()).toEqual([true, true])
  })

  it('この版をすでに使っている人は、以前の版と同じ印が残っていても、端末の設定に合わせる', async () => {
    localStorage.setItem(MIGRATED_KEY, LEGACY_MARK)
    rememberView()
    expect(await openBoard()).toEqual([false, false])
  })

  it('保存のキーの名前を変える前の版を使っていた人も、暗い画面になる', async () => {
    localStorage.setItem('figma-clone-pages', '以前の内容')
    await openBoard()
    expect(await openBoard()).toEqual([true, true])
  })
})
