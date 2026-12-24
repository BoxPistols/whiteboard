import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { applyProperty } from '../editor/applyProperty'
import { SHAPE_FILL } from '../editor/palette'
import { findOpenShift } from '../editor/openSpot'
import { selectObjects } from '../editor/objectGraph'
import { getSceneBox } from '../geometry/absolute'
import { getDefaultBackground } from '../slices/themeSlice'
import { useCanvasStore } from '../store'
import { setupComponentBoard } from '@/tests/componentBoard'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()
const rect = (left: number, top: number, width = 100, height = 100) =>
  new fabric.Rect({ left, top, width, height, strokeWidth: 0 })
const frame = (left: number, top: number, width: number, height: number) => {
  const obj = rect(left, top, width, height)
  obj.data = { type: 'frame' }
  return obj
}
const shiftOf = (...objects: fabric.Object[]) => findOpenShift(board.canvas, objects)

beforeEach(() => {
  board.canvas.setDimensions({ width: 800, height: 600 })
  board.canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
})

describe('新しく置く場所', () => {
  it('空いていて全体が見えるなら、動かさない', () => {
    expect(shiftOf(rect(300, 200))).toEqual({ x: 0, y: 0 })
  })

  it('画面からはみ出す分だけ、余白を空けて内側へ寄せる', () => {
    expect(shiftOf(rect(-60, 200))).toEqual({ x: 76, y: 0 })
    expect(shiftOf(rect(750, 560))).toEqual({ x: -66, y: -76 })
  })

  it('フレームは、上に出る見出しまで見えるようにする', () => {
    expect(shiftOf(frame(300, 0, 200, 200)).y).toBe(22 + 16)
  })

  it('拡大していても、画面の上で寄せる', () => {
    board.canvas.setViewportTransform([2, 0, 0, 2, 0, 0])
    expect(shiftOf(rect(-10, 100, 50, 50)).x).toBe(18)
  })

  it('画面に収まらない大きさなら、寄せない', () => {
    expect(shiftOf(rect(-60, -60, 2000, 100))).toEqual({ x: 0, y: 0 })
  })

  it('似た大きさのものと重なる間、右下へずらす', () => {
    board.canvas.add(rect(300, 200), rect(320, 220))
    expect(shiftOf(rect(300, 200))).toEqual({ x: 40, y: 40 })
  })

  it('大きさの違うものの上には、そのまま置く', () => {
    board.canvas.add(rect(100, 0, 500, 500))
    expect(shiftOf(rect(300, 200))).toEqual({ x: 0, y: 0 })
  })

  it('文字どうしは、大きさが違っても重ねない。図形の上には、そのまま置く', () => {
    const text = (content: string) => new fabric.Textbox(content, { left: 300, top: 200 })
    const long = text('長い文')
    long.set({ width: 400, height: 20 }).setCoords()
    const short = text('短い文')
    short.set({ width: 80, height: 60 }).setCoords()
    board.canvas.add(long)
    expect(shiftOf(short)).toEqual({ x: 20, y: 20 })
    board.canvas.remove(long)
    board.canvas.add(rect(300, 200, 400, 300))
    expect(shiftOf(short)).toEqual({ x: 0, y: 0 })
  })

  it('フレームは、中に置いてあるものを数えず、フレームどうしだけを比べる', () => {
    board.canvas.add(rect(300, 200, 200, 200))
    expect(shiftOf(frame(300, 200, 200, 200))).toEqual({ x: 0, y: 0 })
    board.canvas.add(frame(300, 200, 200, 200))
    expect(shiftOf(frame(300, 200, 200, 200))).toEqual({ x: 20, y: 20 })
  })

  it('右下に見える所が無ければ、左上へずらす', () => {
    board.canvas.add(rect(684, 484))
    expect(shiftOf(rect(684, 484))).toEqual({ x: -20, y: -20 })
  })
})

describe('貼り付け', () => {
  it('続けて貼っても、別のものを同じ所に貼っても重ならない', async () => {
    board.shape('a', { left: 300, top: 200, width: 100, height: 100 })
    board.shape('b', { left: 500, top: 400, width: 110, height: 110 })
    const at = { x: 200, y: 100 }
    selectObjects(board.canvas, [board.find('a')])
    store().copySelection()
    await store().pasteClipboard({ at })
    await store().pasteClipboard({ at })
    selectObjects(board.canvas, [board.find('b')])
    store().copySelection()
    await store().pasteClipboard({ at })
    const spots = board.canvas
      .getObjects()
      .slice(2)
      .map((o) => Math.round(getSceneBox(o).left))
    expect(new Set(spots).size).toBe(3)
  })

  it('「同じ位置に貼り付け」は、重なっていても画面の外でも動かさない', async () => {
    board.shape('a', { left: -500, top: 200, width: 100, height: 100 })
    board.select('a')
    store().copySelection()
    await store().pasteClipboard({ inPlace: true })
    const [a, copy] = board.canvas.getObjects()
    expect([copy.left, copy.top]).toEqual([a.left, a.top])
  })

  it('切り取って貼っても、自動で付いた名前が入れ替わらない', async () => {
    store().insertObjects([rect(100, 200)])
    store().insertObjects([rect(300, 200)])
    const names = () => store().layers.map((l) => l.name)
    const before = names()
    expect(before).toEqual(['四角 2', '四角 1'])
    selectObjects(board.canvas, board.canvas.getObjects())
    store().cutSelection()
    expect(names()).toEqual([])
    await store().pasteClipboard()
    expect(names()).toEqual(before)
  })

  it('コピーした後に明暗を変えていたら、いまの色で置く', async () => {
    useCanvasStore.setState({ canvasBackground: getDefaultBackground('light') })
    const shape = board.shape('a', { left: 300, top: 200, width: 100, height: 100 })
    shape.set({ fill: SHAPE_FILL.light })
    shape.data = { ...shape.data, baseFill: SHAPE_FILL.light, baseTheme: 'light' }
    board.select('a')
    store().copySelection()
    useCanvasStore.setState({ canvasBackground: getDefaultBackground('dark') })
    await store().pasteClipboard()
    expect(board.active().fill).toBe(SHAPE_FILL.dark)
    useCanvasStore.setState({ canvasBackground: getDefaultBackground('light') })
  })

  it('コピーした後に部品を直していたら、直した形で置く', async () => {
    board.shape('a', { left: 300, top: 200, width: 100, height: 100 })
    const { id } = await board.create('a')
    store().copySelection()
    await store().startComponentEdit()
    board.canvas.getObjects().forEach((o) => applyProperty(o, 'fill', '#ff0000', 'light'))
    await store().finishComponentEdit()
    expect(board.definition(id).version).toBeGreaterThan(1)
    await store().pasteClipboard()
    const fills = board
      .instances()
      .map((o) => (o as fabric.Group).getObjects().map((child) => child.fill))
    expect(fills).toEqual([['#ff0000'], ['#ff0000']])
  })
})
