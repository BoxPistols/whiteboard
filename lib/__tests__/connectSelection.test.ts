import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useSelectionOrder } from '@/hooks/canvas/useSelectionOrder'
import { setupCanvasContext } from '@/tests/canvasContext'
import { getBoardMenu } from '../commands/boardMenu'
import { canRunCommand, runCommand } from '../commands/commands'
import { getSceneEndpoints } from '../connectors/connectors'
import { selectObjects } from '../editor/objectGraph'
import { createBoxShape, createLinear, type DrawStyle } from '../editor/shapeFactory'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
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
const HEAD_GAP = 4

let canvas: fabric.Canvas

const store = () => useCanvasStore.getState()
const objectOf = (id: string) => canvas.getObjects().find((o) => o.data?.id === id)!

// 中心が (x, y) にある 100×100 の図形
const addShape = (id: string, x: number, y: number) => {
  const obj = createBoxShape(
    'rectangle',
    { left: x - 50, top: y - 50, width: 100, height: 100 },
    STYLE
  )
  obj.data = { ...obj.data, id }
  store().insertObjects([obj], { select: false })
}

// 選び直した後の、選択の知らせが届くまで待つ
const select = (...ids: string[]) => act(async () => selectObjects(canvas, ids.map(objectOf)))

const connect = () => {
  runCommand('connectSelection')
  return canvas.getActiveObject()!
}
const endsOf = (obj: fabric.Object) => [obj.data?.connect?.start?.id, obj.data?.connect?.end?.id]

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 1200, height: 900 })
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    componentEdit: null,
    openGroupIds: [],
    selectedTool: 'select',
  })
  renderHook(() => useSelectionOrder(canvas))
  addShape('left', 200, 200)
  addShape('right', 600, 200)
  addShape('below', 200, 600)
})
afterEach(() => useCanvasStore.setState({ fabricCanvas: null }))

describe('選んだ2つを矢印でつなぐ', () => {
  it('両端が図形につながり、できた矢印が選ばれる', async () => {
    await select('left', 'right')
    const arrow = connect()
    expect(endsOf(arrow)).toEqual(['left', 'right'])
    const [start, end] = getSceneEndpoints(arrow)
    expect(start.x).toBeCloseTo(250)
    expect(start.y).toBeCloseTo(200)
    expect(end.x).toBeCloseTo(550 - HEAD_GAP)
    expect(end.y).toBeCloseTo(200)
    expect(store().layers[0].objectId).toBe(arrow.data?.id)
  })

  it('1つずつ選んだときは、先に選んだ方から後の方へつなぐ', async () => {
    await select('right')
    await select('right', 'left')
    expect(endsOf(connect())).toEqual(['right', 'left'])
  })

  it('いったん選択を外してからまとめて選んだときは、前の選択を数えない', async () => {
    await select('right')
    await act(async () => void canvas.discardActiveObject())
    await select('right', 'left')
    expect(endsOf(connect())).toEqual(['left', 'right'])
  })

  it('まとめて選んだときは、横に並んでいれば左から右へ、縦に並んでいれば上から下へつなぐ', async () => {
    await select('right', 'left')
    expect(endsOf(connect())).toEqual(['left', 'right'])
    await select('below', 'left')
    expect(endsOf(connect())).toEqual(['left', 'below'])
  })

  it('1つを選んだ後ですべて選んだときも、並びの順につなぐ', async () => {
    store().removeLayers(['below'])
    await select('right')
    await act(async () => void runCommand('selectAll'))
    expect(endsOf(connect())).toEqual(['left', 'right'])
  })

  it('中心が重なっていて、矢印が見えないときは使えない', async () => {
    addShape('over', 205, 200)
    await select('left', 'over')
    expect(canRunCommand('connectSelection')).toBe(false)
  })

  it('メニューに出て、つなげる図形をちょうど2つ選んだときだけ使える', async () => {
    const labels = () => getBoardMenu(false).flatMap((items) => items.map((i) => i.label))
    await select('left', 'right')
    expect(labels()).toContain('矢印でつなぐ')

    await select('left')
    expect(labels()).not.toContain('矢印でつなぐ')
    await select('left', 'right', 'below')
    expect(canRunCommand('connectSelection')).toBe(false)

    const line = createLinear('line', { x: 0, y: 0 }, { x: 50, y: 0 }, STYLE)
    line.data = { ...line.data, id: 'line' }
    store().insertObjects([line], { select: false })
    await select('left', 'line')
    expect(canRunCommand('connectSelection')).toBe(false)
  })
})
