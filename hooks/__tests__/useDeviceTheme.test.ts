import { renderHook } from '@testing-library/react'
import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDeviceTheme } from '@/hooks/useDeviceTheme'
import { useSavedSettings } from '@/hooks/useSavedSettings'
import { setCustomAction } from '@/lib/canvas/pointerAction'
import type { Theme } from '@/lib/slices/pageTheme'
import { DARK_CANVAS_BG, LIGHT_CANVAS_BG } from '@/lib/slices/themeSlice'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'

const BACKGROUND_KEY = 'twb-canvas-bg'

const store = () => useCanvasStore.getState()

let device: Theme
let notify: Set<() => void>
const setDevice = (theme: Theme) => {
  device = theme
  notify.forEach((listener) => listener())
}
// ブラウザを閉じて、開き直したときと同じ読み込み
const reopen = () => {
  useCanvasStore.setState(useCanvasStore.getInitialState(), true)
  store().loadSavedTheme()
  store().loadSavedCanvasBackground()
}

setupCanvasContext()
beforeEach(() => {
  device = 'light'
  notify = new Set()
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes(device)
    },
    addEventListener: (_type: string, listener: () => void) => notify.add(listener),
    removeEventListener: (_type: string, listener: () => void) => notify.delete(listener),
  }))
  reopen()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  useCanvasStore.setState(useCanvasStore.getInitialState(), true)
  document.documentElement.classList.remove('dark')
})

describe('端末の明暗が、開いている間に変わったとき', () => {
  it('選んでいなければ、画面もボードの背景も一緒に変わる', () => {
    renderHook(() => useDeviceTheme())
    expect(store()).toMatchObject({ theme: 'light', canvasBackground: LIGHT_CANVAS_BG })
    setDevice('dark')
    expect(store()).toMatchObject({ theme: 'dark', canvasBackground: DARK_CANVAS_BG })
    expect(document.documentElement).toHaveClass('dark')
    setDevice('light')
    expect(store()).toMatchObject({ theme: 'light', canvasBackground: LIGHT_CANVAS_BG })
  })

  it('ライトかダークを選んでいれば変わらず、端末に合わせる方へ戻すと、すぐにそろう', () => {
    renderHook(() => useDeviceTheme())
    store().setThemeChoice('light')
    setDevice('dark')
    expect(store().theme).toBe('light')
    store().setThemeChoice('system')
    expect(store()).toMatchObject({ theme: 'dark', canvasBackground: DARK_CANVAS_BG })
  })

  it('選んだ背景は変わらない', () => {
    renderHook(() => useDeviceTheme())
    store().setCanvasBackground('#FFFFFF')
    setDevice('dark')
    expect(store()).toMatchObject({ theme: 'dark', canvasBackground: '#FFFFFF' })
    expect(localStorage.getItem(BACKGROUND_KEY)).toBe('#FFFFFF')
  })

  it('閉じている間に変わっても、背景だけが前の明るさで残らない', () => {
    renderHook(() => useDeviceTheme())
    setDevice('dark')
    device = 'light'
    reopen()
    expect(store()).toMatchObject({ theme: 'light', canvasBackground: LIGHT_CANVAS_BG })
  })

  it('以前の版が残した初期色も、端末に合わせる方へ変えた後に、選んだ色とみなさない', () => {
    localStorage.setItem('twb-theme', 'dark')
    localStorage.setItem(BACKGROUND_KEY, DARK_CANVAS_BG)
    device = 'dark'
    reopen()
    store().setThemeChoice('system')
    device = 'light'
    reopen()
    expect(store()).toMatchObject({ theme: 'light', canvasBackground: LIGHT_CANVAS_BG })
  })

  it('別のタブで選んだ背景がまだ届いていなくても、消さない', () => {
    renderHook(() => useDeviceTheme())
    localStorage.setItem(BACKGROUND_KEY, '#FFFFFF')
    setDevice('dark')
    expect(localStorage.getItem(BACKGROUND_KEY)).toBe('#FFFFFF')
  })

  it('画面を閉じた後は、知らせを受け取らない', () => {
    renderHook(() => useDeviceTheme()).unmount()
    expect(notify.size).toBe(0)
  })
})

describe('操作の途中で、端末の明暗が変わったとき', () => {
  let canvas: fabric.Canvas
  beforeEach(() => {
    vi.useFakeTimers()
    canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
    useCanvasStore.setState({ fabricCanvas: canvas })
    renderHook(() => useDeviceTheme())
  })

  it('描き終えるまで待つ', () => {
    setCustomAction(canvas, true)
    setDevice('dark')
    vi.advanceTimersByTime(1000)
    expect(store().theme).toBe('light')
    setCustomAction(canvas, false)
    vi.advanceTimersByTime(300)
    expect(store().theme).toBe('dark')
  })

  it('別のタブで設定を変えた知らせが届いても、描き終えるまで待つ', () => {
    renderHook(() => useSavedSettings())
    setCustomAction(canvas, true)
    device = 'dark'
    localStorage.setItem('twb-grid', '{}')
    window.dispatchEvent(new StorageEvent('storage', { key: 'twb-grid' }))
    vi.advanceTimersByTime(1000)
    expect(store().theme).toBe('light')
    setCustomAction(canvas, false)
    vi.advanceTimersByTime(300)
    expect(store()).toMatchObject({ theme: 'dark', canvasBackground: DARK_CANVAS_BG })
  })

  it('文字を書き終えるまで待つ。その間に元へ戻れば、変わらない', () => {
    const text = new fabric.IText('あ')
    canvas.add(text)
    canvas.setActiveObject(text)
    text.enterEditing()
    setDevice('dark')
    vi.advanceTimersByTime(1000)
    expect(store().theme).toBe('light')
    setDevice('light')
    text.exitEditing()
    vi.advanceTimersByTime(300)
    expect(store().theme).toBe('light')
  })
})
