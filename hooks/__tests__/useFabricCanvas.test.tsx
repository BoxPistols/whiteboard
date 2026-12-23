import { StrictMode, useRef } from 'react'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useFabricCanvas } from '@/hooks/canvas/useFabricCanvas'
import { usePageSync } from '@/hooks/canvas/usePageSync'
import { savePagesToDB } from '@/lib/storage'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  onSavedElsewhere: vi.fn(() => () => undefined),
  keepUnsaved: vi.fn(() => true),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const PAGE_ID = 'page-1'

const store = () => useCanvasStore.getState()
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const countSaved = (canvasData: string | null) => canvasData?.split('"id":"drawn"').length ?? 0

function Board() {
  const ref = useRef<HTMLCanvasElement>(null)
  usePageSync(useFabricCanvas(ref))
  return (
    <div>
      <canvas ref={ref} />
    </div>
  )
}

// 開発時と同じ二重の実行で開き、1つ描く
const drawOnBoard = async (key = 'first') => {
  const view = render(<Board key={key} />, { wrapper: StrictMode })
  await wait(0)
  const canvas = store().fabricCanvas!
  store().insertObjects([new fabric.Rect({ width: 10, height: 10, data: { id: 'drawn' } })])
  return { ...view, canvas }
}

setupCanvasContext()

describe('ボードの片付け', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(savePagesToDB).mockClear()
    useCanvasStore.setState({
      pages: [{ id: PAGE_ID, name: PAGE_ID, canvasData: null, layers: [] }],
      currentPageId: PAGE_ID,
      loadedPageId: null,
      pagesInitialized: true,
      layers: [],
      history: [],
      historyIndex: -1,
    })
  })
  afterEach(() => {
    store().clearHistory()
    vi.useRealTimers()
    useCanvasStore.setState({ pagesInitialized: false })
  })

  it('画面が急に外れても、描いた直後の内容が保存され、空の内容では上書きされない', async () => {
    const { unmount } = await drawOnBoard()
    expect(savePagesToDB).not.toHaveBeenCalled()
    unmount()
    await wait(1000)
    const [pages] = vi.mocked(savePagesToDB).mock.lastCall!
    expect(countSaved(pages[0].canvasData)).toBe(2)
    expect(pages[0].layers).toHaveLength(1)
  })

  it('画面を作り直しても、描いたものが新しいキャンバスに出る', async () => {
    const { rerender, canvas } = await drawOnBoard()
    rerender(<Board key="second" />)
    await wait(0)
    expect(store().fabricCanvas).not.toBe(canvas)
    expect(
      store()
        .fabricCanvas?.getObjects()
        .map((o) => o.data?.id)
    ).toEqual(['drawn'])
  })

  it('作り直したばかりの空のキャンバスを、開いていたページの内容として保存しない', async () => {
    const { unmount } = await drawOnBoard()
    unmount()
    store().setFabricCanvas(new fabric.Canvas(null, { renderOnAddRemove: false }))
    store().saveCurrentPage()
    expect(countSaved(store().pages[0].canvasData)).toBe(2)
  })

  it('片付けた後に、ほかの処理から描画を頼まれても、描こうとしない', async () => {
    const { unmount, canvas } = await drawOnBoard()
    unmount()
    const renderAll = vi.spyOn(canvas, 'renderAll').mockReturnValue(canvas)
    canvas.requestRenderAll()
    await wait(100)
    expect(renderAll).not.toHaveBeenCalled()
  })
})
