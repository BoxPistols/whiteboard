import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { fabric } from 'fabric'
import { useThumbnail } from '../library/useThumbnail'
import type { ComponentContent } from '@/lib/components/componentTypes'
import { walkObjects } from '@/lib/geometry/resize'
import { DARK_CANVAS_BG, LIGHT_CANVAS_BG } from '@/lib/slices/themeSlice'
import { useCanvasStore } from '@/lib/store'
import { createEmptyTokensData, TOKENS_STORAGE_KEY } from '@/lib/tokens/tokenConstants'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  migrateToIndexedDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const SAVED = 'data:,saved'

const contentOf = (width: number, height: number): ComponentContent => ({
  node: { type: 'group', width, height, objects: [{ type: 'rect', width, height }] },
  width,
  height,
  thumbnail: SAVED,
})

// jsdom には 2D 描画が無いため、写す範囲・描いた回数・渡した色だけを確かめる
let toDataURL: ReturnType<typeof vi.spyOn>
const lastArea = () => toDataURL.mock.lastCall?.[0]
const show = (content: ComponentContent) => renderHook(() => useThumbnail(content)).result

describe('useThumbnail', () => {
  beforeEach(() => {
    let count = 0
    toDataURL = vi
      .spyOn(fabric.StaticCanvas.prototype, 'toDataURL')
      .mockImplementation(() => `data:,drawn-${(count += 1)}`)
    useCanvasStore.setState({ theme: 'light', canvasBackground: LIGHT_CANVAS_BG })
  })
  afterEach(() => vi.restoreAllMocks())

  it('描き終わるまでは保存してある絵を見せ、全体が収まる大きさで描き直す', async () => {
    const picture = show(contentOf(384, 96))
    expect(picture.current).toBe(SAVED)
    await waitFor(() => expect(picture.current).toBe('data:,drawn-1'))
    expect(lastArea()).toMatchObject({
      left: -2,
      top: -2,
      width: 388,
      height: 100,
      multiplier: 0.5,
    })
  })

  it('大きさが整数に切り捨てられても、下の端の枠線を切り落とさない', async () => {
    const picture = show(contentOf(800, 333))
    await waitFor(() => expect(picture.current).toBe('data:,drawn-1'))
    const { top, height, multiplier } = lastArea()
    expect(Math.trunc(height * multiplier)).toBeGreaterThanOrEqual((333 - top) * multiplier)
  })

  it('ボードの色が変わると描き直す。同じ見た目では、控えを使う', async () => {
    const content = contentOf(100, 50)
    const picture = show(content)
    await waitFor(() => expect(picture.current).toBe('data:,drawn-1'))
    act(() => useCanvasStore.setState({ theme: 'dark', canvasBackground: DARK_CANVAS_BG }))
    await waitFor(() => expect(picture.current).toBe('data:,drawn-2'))
    expect(show(content).current).toBe('data:,drawn-2')
    expect(toDataURL).toHaveBeenCalledTimes(2)
  })

  it('保存してあるトークンを読み直したときも、描き直す', async () => {
    const picture = show(contentOf(100, 50))
    await waitFor(() => expect(picture.current).toBe('data:,drawn-1'))
    localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(createEmptyTokensData()))
    act(() => useCanvasStore.getState().loadSavedTokens())
    await waitFor(() => expect(picture.current).toBe('data:,drawn-2'))
  })

  it('別のグループにある図形の上に重なる文字も、その図形の色に合わせる', async () => {
    // 文字の幅を測るためだけの、描画機能の代わり
    Object.assign(fabric, { _measuringContext: { measureText: () => ({ width: 10 }) } })
    const colors: unknown[] = []
    toDataURL.mockImplementation(function (this: fabric.StaticCanvas) {
      walkObjects(this.getObjects()[0], (o) => o.type === 'textbox' && colors.push(o.fill))
      return 'data:,drawn'
    })
    const surface = { type: 'rect', left: -50, top: -25, width: 100, height: 50, fill: '#1E293B' }
    const text = { type: 'textbox', left: -20, top: -10, width: 40, text: '文字', fill: '#000000' }
    const group = { type: 'group', left: -20, top: -10, width: 40, height: 20, objects: [text] }
    const content = contentOf(100, 50)
    show({ ...content, node: { ...content.node, objects: [surface, group] } })
    await waitFor(() => expect(colors).toEqual(['#ffffff']))
  })

  it.each([
    ['横', 800, 1],
    ['縦', 2, 600],
  ])('長い%sの線は、細くなって消えないように真ん中だけを写す', async (_, width, height) => {
    const picture = show(contentOf(width, height))
    await waitFor(() => expect(picture.current).toBe('data:,drawn-1'))
    const area = lastArea()
    expect(Math.min(area.width, area.height) * area.multiplier).toBeGreaterThanOrEqual(2)
    expect(area.left + area.width / 2).toBeCloseTo(width / 2)
    expect(area.top + area.height / 2).toBeCloseTo(height / 2)
  })
})
