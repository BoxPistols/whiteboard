import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import WritingActions from '../board/selection/WritingActions'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { stopTextEditing } from '@/lib/text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

const setClipboard = (value: unknown) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value })
const names = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))

let canvas: fabric.Canvas
let text: fabric.Textbox

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  canvas.requestRenderAll = () => canvas
  setClipboard({ readText: vi.fn(), writeText: vi.fn() })
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], openGroupIds: [] })
  text = createTextAt({ x: 100, y: 100 }, { text: 'あいう' })
  useCanvasStore.getState().insertObjects([text])
  startTextEditing(canvas, text)
})
afterEach(() => {
  cleanup()
  stopTextEditing(canvas)
  setClipboard(undefined)
  useCanvasStore.setState({ fabricCanvas: null })
})

// 部品の中の文字のように、書式を変えられないとき
const renderActions = () => render(<WritingActions canvas={canvas} props={{}} isDocked />)
const select = (start: number, end: number) =>
  act(async () => {
    text.setSelectionStart(start)
    text.setSelectionEnd(end)
  })

describe('文字を書いている間の操作', () => {
  it('「コピー」は、範囲を選んでいる間だけ出す', async () => {
    await select(1, 1)
    renderActions()
    expect(names()).toEqual(['貼り付け', '完了'])
    await select(1, 3)
    expect(names()).toEqual(['コピー', '貼り付け', '完了'])
    await select(3, 3)
    expect(names()).toEqual(['貼り付け', '完了'])
  })

  it('クリップボードの機能が無いブラウザでは、「完了」だけを出す', () => {
    setClipboard(undefined)
    renderActions()
    expect(names()).toEqual(['完了'])
  })

  it('「完了」で書き終える', () => {
    renderActions()
    fireEvent.click(screen.getByRole('button', { name: '完了' }))
    expect(text.isEditing).toBe(false)
  })
})
