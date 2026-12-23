import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useBoardMenu } from '@/hooks/canvas/useBoardMenu'
import { createSticky } from '@/lib/editor/sticky'
import { setLabel } from '@/lib/label/shapeLabel'
import { useCanvasStore } from '@/lib/store'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor, stopTextEditing } from '@/lib/text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

const INSIDE = { clientX: 200, clientY: 200 }
const OUTSIDE = { clientX: 600, clientY: 500 }
const clipboard = {
  readText: vi.fn<() => Promise<string>>(),
  writeText: vi.fn<(text: string) => Promise<void>>(),
}
const setClipboard = (value: unknown) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value })

let canvas: fabric.Canvas

const editor = () => getActiveEditor(canvas)!
const setup = () => {
  const { result } = renderHook(() => useBoardMenu(canvas))
  return {
    open: (at: typeof INSIDE) => {
      const nativeEvent = new MouseEvent('contextmenu', at)
      const event = { ...at, nativeEvent, preventDefault: vi.fn() }
      act(() => result.current.open(event as unknown as React.MouseEvent))
    },
    select: (id: string) => act(() => result.current.select(id)),
    ids: () => result.current.menu?.groups.flat().map(({ id }) => id),
  }
}

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  canvas.requestRenderAll = () => canvas
  clipboard.readText.mockReset().mockResolvedValue('貼った文')
  clipboard.writeText.mockReset().mockResolvedValue(undefined)
  setClipboard(clipboard)
  useCanvasStore.setState({
    fabricCanvas: canvas,
    selectedTool: 'select',
    layers: [],
    components: [],
    openGroupIds: [],
  })
  const sticky = createSticky({ x: 200, y: 200 }, '#FEF3B5')
  setLabel(sticky, { text: 'あいうえお' })
  useCanvasStore.getState().insertObjects([sticky])
  startTextEditing(canvas, sticky)
})
afterEach(() => {
  stopTextEditing(canvas)
  setClipboard(undefined)
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('書いている文字の上で開いたメニュー', () => {
  it('書き終えずに、その文字に使う操作だけを並べる', () => {
    const menu = setup()
    menu.open(INSIDE)
    expect(menu.ids()).toEqual([
      'writing:cut',
      'writing:copy',
      'writing:paste',
      'writing:selectAll',
    ])
    expect(editor().getSelectedText()).toBe('あいうえお')
  })

  it('範囲を選んでいなければ、切り取りとコピーを出さない', () => {
    editor().setSelectionStart(5)
    const menu = setup()
    menu.open(INSIDE)
    expect(menu.ids()).toEqual(['writing:paste', 'writing:selectAll'])
    menu.select('writing:selectAll')
    expect(editor().getSelectedText()).toBe('あいうえお')
  })

  it('切り取りも貼り付けも、書いている文字だけに効く', async () => {
    editor().setSelectionStart(1)
    editor().setSelectionEnd(3)
    const menu = setup()
    menu.open(INSIDE)
    menu.select('writing:cut')
    await vi.waitFor(() => expect(editor().text).toBe('あえお'))
    expect(clipboard.writeText).toHaveBeenCalledWith('いう')
    menu.select('writing:paste')
    await vi.waitFor(() => expect(editor().text).toBe('あ貼った文えお'))
    stopTextEditing(canvas)
    expect(canvas.getObjects()).toHaveLength(1)
  })

  it('クリップボードの機能が無ければ、すべて選択だけを出す', () => {
    setClipboard(undefined)
    const menu = setup()
    menu.open(INSIDE)
    expect(menu.ids()).toEqual(['writing:selectAll'])
  })

  it('文字の外で開いたときは、書き終えて、ボードの操作を並べる', () => {
    const menu = setup()
    menu.open(OUTSIDE)
    expect(getActiveEditor(canvas)).toBeNull()
    expect(menu.ids()).toContain('paste')
    expect(menu.ids()?.some((id) => id.startsWith('writing:'))).toBe(false)
  })
})
