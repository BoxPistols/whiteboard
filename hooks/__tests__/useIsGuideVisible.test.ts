import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Layer } from '@/types'
import { useIsGuideVisible } from '@/hooks/useIsGuideVisible'
import { useCanvasStore } from '@/lib/store'

const LAYER = { id: 'layer-a', objectId: 'a', name: '付箋', type: 'STICKY' } as unknown as Layer
const DELAY_MS = 400

const render = () => renderHook(() => useIsGuideVisible()).result
const setLayers = (layers: Layer[]) => act(() => useCanvasStore.setState({ layers }))
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const pointer = (type: 'pointerdown' | 'pointerup') =>
  act(() => void window.dispatchEvent(new Event(type)))

beforeEach(() => {
  vi.useFakeTimers()
  useCanvasStore.setState({
    pagesInitialized: true,
    loadedPageId: 'page-a',
    componentEdit: null,
    selectedTool: 'select',
    layers: [],
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  useCanvasStore.setState({ pagesInitialized: false, loadedPageId: null, layers: [] })
})

describe('空のボードの案内を出すか', () => {
  it('空のページを開いたら、すぐに出す', () => {
    expect(render().current).toBe(true)
  })

  it('置いたらすぐに消す', () => {
    const shown = render()
    setLayers([LAYER])
    expect(shown.current).toBe(false)
  })

  it('要素が無くなったときは、少したってから出す', () => {
    useCanvasStore.setState({ layers: [LAYER] })
    const shown = render()
    setLayers([])
    wait(DELAY_MS - 1)
    expect(shown.current).toBe(false)
    wait(1)
    expect(shown.current).toBe(true)
  })

  it('押している間は出さず、離してから数え始める', () => {
    useCanvasStore.setState({ layers: [LAYER] })
    const shown = render()
    pointer('pointerdown')
    setLayers([])
    wait(DELAY_MS * 3)
    expect(shown.current).toBe(false)
    pointer('pointerup')
    wait(DELAY_MS - 1)
    expect(shown.current).toBe(false)
    wait(1)
    expect(shown.current).toBe(true)
  })

  it('待っている間に置いたら、出さない', () => {
    useCanvasStore.setState({ layers: [LAYER] })
    const shown = render()
    setLayers([])
    wait(DELAY_MS / 2)
    setLayers([LAYER])
    wait(DELAY_MS * 2)
    expect(shown.current).toBe(false)
  })

  it('空のページへ移ったときは、待たずに出す', () => {
    useCanvasStore.setState({ layers: [LAYER] })
    const shown = render()
    act(() => useCanvasStore.setState({ loadedPageId: 'loading' }))
    setLayers([])
    act(() => useCanvasStore.setState({ loadedPageId: 'page-b' }))
    expect(shown.current).toBe(true)
  })
})
