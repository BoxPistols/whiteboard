import { act, fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { useBoardMenu } from '../canvas/useBoardMenu'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 0, textFill: '', stickyColor: '' },
  theme: 'light',
}
// ボードは、左のパネルの右に置かれている
const BOARD = new DOMRect(240, 0, 960, 900)

let canvas: fabric.Canvas

// 右クリックのキーでは、フォーカスのある所が無いと、画面の左上に届く
const pressMenuKey = (target: Element = document.body) =>
  act(() => {
    fireEvent.keyDown(document.activeElement!, { key: 'ContextMenu' })
    fireEvent.contextMenu(target, { clientX: 1, clientY: 1 })
  })
const setup = () => renderHook(() => useBoardMenu(canvas)).result
const labelsOf = (result: ReturnType<typeof setup>) =>
  result.current.menu?.groups.flat().map((item) => item.label)

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: BOARD.width, height: BOARD.height })
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  canvas.getElement().getBoundingClientRect = () => BOARD
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], selectedTool: 'select' })
})
afterEach(() => useCanvasStore.setState({ fabricCanvas: null }))

const addShape = () => {
  const obj = createBoxShape('rectangle', { left: 100, top: 200, width: 160, height: 100 }, STYLE)
  useCanvasStore.getState().insertObjects([obj])
  return obj
}

describe('右クリックのキーで開くメニュー', () => {
  it('選択を変えずに、選んだ要素のそばへ、その要素のメニューを開く', () => {
    const obj = addShape()
    const result = setup()
    pressMenuKey()
    expect(canvas.getActiveObject()).toBe(obj)
    expect(labelsOf(result)).toContain('複製')
    expect(result.current.menu?.rect).toEqual({ left: 340, top: 200, right: 500, bottom: 300 })
    // 貼り付け先は、要素の中心（180, 250）から少しずらす
    expect(result.current.menu?.origin.at).toEqual({ x: 200, y: 270 })
  })

  it('何も選んでいなければ、ボードの中央に、ボードのメニューを開く', () => {
    const result = setup()
    pressMenuKey()
    expect(labelsOf(result)).toContain('すべて選択')
    expect(result.current.menu).toMatchObject({
      x: 720,
      y: 450,
      origin: { at: { x: 480, y: 450 } },
    })
    expect(result.current.menu?.rect).toBeUndefined()
  })

  it('画面の外にある要素を選んでいるときは、見える所まで動かしてから開く', () => {
    const obj = addShape()
    canvas.setViewportTransform([1, 0, 0, 1, 5000, 0])
    canvas.setActiveObject(obj)
    const result = setup()
    pressMenuKey()
    const { left, right } = result.current.menu!.rect!
    expect(left).toBeGreaterThanOrEqual(BOARD.left)
    expect(right).toBeLessThanOrEqual(BOARD.right)
  })

  it('ボタンや入力欄にいるときは、その場所のメニューに任せる', () => {
    addShape()
    const result = setup()
    const button = document.body.appendChild(document.createElement('button'))
    button.focus()
    pressMenuKey(button)
    expect(result.current.menu).toBeNull()
    button.remove()
  })

  it('キーを使った後でも、マウスの右クリックには反応しない（ボードの側で受け取る）', () => {
    addShape()
    const result = setup()
    fireEvent.keyDown(document.body, { key: 'v' })
    fireEvent.pointerDown(document.body)
    fireEvent.contextMenu(document.body, { button: 2 })
    expect(result.current.menu).toBeNull()
  })

  it('Shift を押し続けた右クリックを、キーで開いたものと間違えない', () => {
    addShape()
    const result = setup()
    fireEvent.keyDown(document.body, { key: 'Shift' })
    fireEvent.pointerDown(document.body)
    fireEvent.keyDown(document.body, { key: 'Shift', repeat: true })
    fireEvent.contextMenu(document.body, { button: 2 })
    expect(result.current.menu).toBeNull()
  })
})
