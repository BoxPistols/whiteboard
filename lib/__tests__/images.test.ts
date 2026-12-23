import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { downscaleImageDataUrl } from '../canvasUtils'
import { insertImageFiles } from '../editor/images'
import { useCanvasStore } from '../store'

const store = () => useCanvasStore.getState()
const SLOW_MS = 600

let canvas: fabric.Canvas
// 読み込みの終わりを、テストの側で決める
let finishLoading: () => void

const pngFile = () => new File(['x'], 'a.png', { type: 'image/png' })

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 800, height: 600 })
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({
    fabricCanvas: canvas,
    currentPageId: 'page-1',
    layers: [],
    notice: null,
    componentEdit: null,
    openGroupIds: [],
  })
  // jsdom は画像を読み込まない
  vi.stubGlobal(
    'Image',
    class {
      width = 100
      height = 80
      onload: (() => void) | null = null
      set src(_url: string) {
        queueMicrotask(() => this.onload?.())
      }
    }
  )
  vi.spyOn(fabric.Image, 'fromURL').mockImplementation((_url, callback) => {
    finishLoading = () => {
      const element = document.createElement('canvas')
      element.width = 100
      element.height = 80
      callback?.(new fabric.Image(element as unknown as HTMLImageElement))
    }
    return fabric.Image as never
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  useCanvasStore.setState({ fabricCanvas: null })
})

// 画像の読み込みが始まった所まで進める
const start = async (): Promise<{ task: Promise<boolean> }> => {
  const task = insertImageFiles([pngFile()], { x: 400, y: 300 })
  await vi.waitFor(() => expect(fabric.Image.fromURL).toHaveBeenCalled())
  return { task }
}

describe('画像の追加', () => {
  it('読み込めたら、押した所を中心に置く', async () => {
    const { task } = await start()
    finishLoading()
    expect(await task).toBe(true)
    const { x, y } = canvas.getObjects()[0].getCenterPoint()
    expect([Math.round(x), Math.round(y)]).toEqual([400, 300])
    expect(store().notice).toBeNull()
  })

  it('読み込んでいる間にページが替わったら、置かずに知らせる', async () => {
    const { task } = await start()
    useCanvasStore.setState({ currentPageId: 'page-2' })
    finishLoading()
    await task
    expect(canvas.getObjects()).toHaveLength(0)
    expect(store().notice?.text).toBe('ページを切り替えたため、画像を追加しませんでした')
  })

  it('時間がかかるときは待っていることを知らせ、終わったら消す', async () => {
    const { task } = await start()
    await new Promise((resolve) => setTimeout(resolve, SLOW_MS))
    expect(store().notice?.text).toBe('画像を読み込んでいます')
    finishLoading()
    await task
    expect(store().notice).toBeNull()
  })
})

describe('大きな画像の縮小', () => {
  it.each([
    ['image/jpeg', 'image/jpeg'],
    ['image/png', 'image/png'],
    ['image/webp', 'image/webp'],
    ['image/svg+xml', 'image/png'],
    ['image/gif', 'image/png'],
    ['image/avif', 'image/png'],
  ])('%s は %s で書き出す', async (source, expected) => {
    vi.stubGlobal(
      'Image',
      class {
        width = 4000
        height = 3000
        onload: (() => void) | null = null
        set src(_url: string) {
          queueMicrotask(() => this.onload?.())
        }
      }
    )
    const toDataURL = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockImplementation((type) => `data:${type};base64,`)
    expect(await downscaleImageDataUrl(`data:${source};base64,AAAA`)).toContain(expected)
    expect(toDataURL).toHaveBeenCalledOnce()
  })
})
