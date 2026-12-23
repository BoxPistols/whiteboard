import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useToolMode } from '@/hooks/canvas/useToolMode'
import type { Tool } from '@/types'
import { setupCanvasContext } from '@/tests/canvasContext'
import { runCommand } from '../commands/commands'
import { isFrame } from '../frames/frames'
import { boxCenter, getSceneBox } from '../geometry/absolute'
import { getLinearEndpoints } from '../geometry/linear'
import { useCanvasStore } from '../store'
import { getActiveEditor, stopTextEditing } from '../text/writing'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const VIEW = { width: 1200, height: 900 }
const CENTER = { x: 600, y: 450 }

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const pressEnter = () => runCommand('openSelection')
const drawWithEnter = (tool: Tool): fabric.Object => {
  runCommand(`setTool:${tool}`)
  pressEnter()
  return canvas.getActiveObject()!
}
const centerOf = (obj: fabric.Object) => boxCenter(getSceneBox(obj))

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, VIEW)
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    componentEdit: null,
    openGroupIds: [],
    selectedTool: 'select',
    isToolLocked: false,
    gridSnapEnabled: false,
  })
  // 描く道具に持ち替えると、いまの選択が外れる
  renderHook(() => useToolMode(canvas))
})
afterEach(() => {
  stopTextEditing(canvas)
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('描く道具を選んで Enter を押すと、1つ置ける', () => {
  it.each([
    ['rectangle', 160, 96],
    ['circle', 120, 120],
    ['diamond', 160, 120],
    ['triangle', 140, 120],
    ['frame', 480, 320],
  ] as const)('%s は、見えている範囲の中央に、クリックで置くのと同じ大きさで置く', (tool, w, h) => {
    const obj = drawWithEnter(tool)
    const box = getSceneBox(obj)
    expect([box.width, box.height]).toEqual([w, h])
    expect(centerOf(obj)).toEqual(CENTER)
    expect(store().layers).toHaveLength(1)
    expect(store().selectedTool).toBe('select')
  })

  it.each(['line', 'arrow'] as const)('%s は、中央に横向きに置く', (tool) => {
    const [start, end] = getLinearEndpoints(drawWithEnter(tool))
    expect(start).toEqual({ x: CENTER.x - 80, y: CENTER.y })
    expect(end).toEqual({ x: CENTER.x + 80, y: CENTER.y })
    expect(store().selectedTool).toBe('select')
  })

  it.each(['sticky', 'text'] as const)('%s は、置いたらそのまま書き始められる', (tool) => {
    drawWithEnter(tool)
    expect(getActiveEditor(canvas)).not.toBeNull()
    expect(store().selectedTool).toBe('select')
  })

  it('画面を動かして拡大していても、見えている範囲の中央に置く', () => {
    canvas.setViewportTransform([2, 0, 0, 2, -1000, -400])
    expect(centerOf(drawWithEnter('rectangle'))).toEqual({ x: 800, y: 425 })
  })

  it('グリッドに合わせて置く設定では、クリックしたときと同じく、中心を線の交点に合わせる', () => {
    useCanvasStore.setState({ gridSnapEnabled: true, gridSize: 80 })
    expect(centerOf(drawWithEnter('rectangle'))).toEqual({ x: 640, y: 480 })
    expect(centerOf(drawWithEnter('rectangle'))).toEqual({ x: 720, y: 560 })
  })

  it('続けて置くと、下のものが隠れないように、少しずつずらす', () => {
    const centers = [1, 2, 3].map(() => centerOf(drawWithEnter('rectangle')))
    expect(centers).toEqual([
      CENTER,
      { x: CENTER.x + 20, y: CENTER.y + 20 },
      { x: CENTER.x + 40, y: CENTER.y + 40 },
    ])
  })

  it('書いて背が伸びた付箋にも、重ならないようにずらす', () => {
    drawWithEnter('sticky')
    stopTextEditing(canvas)
    const [first] = canvas.getObjects()
    first.set({ height: 400 })

    drawWithEnter('sticky')
    stopTextEditing(canvas)
    const second = canvas.getObjects()[1]
    expect([second.left, second.top]).toEqual([first.left! + 20, first.top! + 20])
  })

  it('フレームは、中央にある要素を囲んで置き、その要素を中身にする', () => {
    const rect = drawWithEnter('rectangle')
    const frame = drawWithEnter('frame')
    expect(centerOf(frame)).toEqual(CENTER)
    const frameLayer = store().layers.find((l) => l.objectId === frame.data?.id)!
    expect(store().layers.find((l) => l.objectId === rect.data?.id)?.parentId).toBe(frameLayer.id)
  })

  it('部品の編集中は、フレームの代わりに四角を置く', () => {
    useCanvasStore.setState({ componentEdit: {} as never })
    const obj = drawWithEnter('frame')
    expect(isFrame(obj)).toBe(false)
    expect(obj.type).toBe('rect')
  })

  it.each(['select', 'hand', 'pencil', 'eraser'] as const)('%s では、何もしない', (tool) => {
    runCommand(`setTool:${tool}`)
    expect(pressEnter()).toBe(false)
    expect(canvas.getObjects()).toHaveLength(0)
    expect(store().selectedTool).toBe(tool)
  })

  it('続けて使う設定で描いた図形を選んでいるときは、置かずに、その図形へ文字を書く', () => {
    store().setSelectedTool('rectangle', { isLocked: true })
    pressEnter()
    expect(store().selectedTool).toBe('rectangle')
    const [rect] = canvas.getObjects()

    pressEnter()
    expect(getActiveEditor(canvas)).not.toBeNull()
    stopTextEditing(canvas)
    expect(canvas.getObjects()).toEqual([rect])
  })
})
