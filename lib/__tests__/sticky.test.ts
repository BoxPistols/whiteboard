import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { boxToScreen } from '../canvas/viewport'
import { boxFromClick, createBoxShape } from '../editor/shapeFactory'
import { createSticky, STICKY_SIZE } from '../editor/sticky'
import { writeNextSticky } from '../editor/stickyNeighbor'
import { getSceneBox } from '../geometry/absolute'
import { isSticky } from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'
import { stopTextEditing } from '../text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

const YELLOW = '#FEF3B5'
const WIDTH = 800
const HEIGHT = 600

let canvas: fabric.Canvas

const stickies = () => canvas.getObjects().filter(isSticky)
const sizeOf = (obj: fabric.Object) => {
  const { width, height } = getSceneBox(obj)
  return [width, height]
}
const addSticky = (x: number, y: number) => {
  const sticky = createSticky({ x, y }, YELLOW)
  useCanvasStore.getState().insertObjects([sticky])
  return sticky
}

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: WIDTH, height: HEIGHT })
  canvas.requestRenderAll = () => canvas
  vi.spyOn(canvas.getElement(), 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, WIDTH, HEIGHT)
  )
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    components: [],
    openGroupIds: [],
    history: [],
    historyIndex: -1,
  })
})
afterEach(() => {
  stopTextEditing(canvas)
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('付箋の大きさ', () => {
  it('どの作り方でも、枠線まで含めた外側の大きさが同じになる', () => {
    const style = {
      defaults: { fill: '', stroke: '', strokeWidth: 2, textFill: '', stickyColor: YELLOW },
      theme: 'light',
    } as const
    const clicked = createBoxShape('sticky', boxFromClick('sticky', { x: 200, y: 200 }), style)
    const added = createSticky({ x: 200, y: 200 }, YELLOW)
    expect(sizeOf(clicked)).toEqual([STICKY_SIZE, STICKY_SIZE])
    expect(getSceneBox(added)).toEqual(getSceneBox(clicked))
    expect(added.data?.minHeight).toBe(clicked.data?.minHeight)
  })
})

describe('付箋を続けて書く', () => {
  it('隣に無ければ、同じ大きさの付箋を足して書き始める', () => {
    const first = addSticky(100, 200)
    writeNextSticky(canvas, first, 'right')
    expect(stickies()).toHaveLength(2)
    const next = getActiveTarget(canvas)!
    expect(next).not.toBe(first)
    expect(getSceneBox(next).left).toBe(getSceneBox(first).left + STICKY_SIZE + 20)
    expect(sizeOf(next)).toEqual(sizeOf(first))
  })

  it('隣にあれば、足さずにそれへ移る', () => {
    const first = addSticky(100, 200)
    const second = addSticky(300, 200)
    writeNextSticky(canvas, first, 'right')
    expect(stickies()).toHaveLength(2)
    expect(getActiveTarget(canvas)).toBe(second)
  })

  it('自動で並べるフレームの中では、フォルダに入れた付箋からでも、同じフォルダに足す', () => {
    const first = addSticky(100, 200)
    const { frameSelection, groupLayersIntoFolder, layers } = useCanvasStore.getState()
    groupLayersIntoFolder([layers[0].id])
    const folderId = useCanvasStore.getState().layers.find((l) => l.type === 'FRAME')?.id
    canvas.setActiveObject(first)
    frameSelection({ direction: 'row', gap: 16, padding: 24, align: 'start' })
    const frame = useCanvasStore.getState().layers.find((l) => l.type === 'SECTION')
    useCanvasStore.setState((s) => ({
      layers: s.layers.map((l) => {
        if (l.id === folderId) return { ...l, parentId: frame?.id }
        return l.objectId === first.data?.id ? { ...l, parentId: folderId } : l
      }),
    }))
    writeNextSticky(canvas, first, 'right')
    const added = getActiveTarget(canvas)
    const layer = useCanvasStore.getState().layers.find((l) => l.objectId === added?.data?.id)
    expect(added).not.toBe(first)
    expect(layer?.parentId).toBe(folderId)
  })

  it('隠した付箋には書かず、見える付箋を足す', () => {
    const first = addSticky(100, 200)
    const hidden = addSticky(300, 200)
    hidden.set({ visible: false })
    writeNextSticky(canvas, first, 'right')
    expect(stickies()).toHaveLength(3)
    expect(getActiveTarget(canvas)).not.toBe(hidden)
    expect(getActiveTarget(canvas)?.visible).toBe(true)
  })

  it.each([
    ['右', 'right', 700, 200],
    ['左', 'left', 100, 200],
    ['下', 'down', 200, 500],
  ] as const)('%sの画面の外へ続けるときは、全体が見える所まで動かす', (_, direction, x, y) => {
    writeNextSticky(canvas, addSticky(x, y), direction)
    const box = boxToScreen(canvas, getSceneBox(getActiveTarget(canvas)!))
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.top).toBeGreaterThanOrEqual(0)
    expect(box.left + box.width).toBeLessThanOrEqual(WIDTH)
    expect(box.top + box.height).toBeLessThanOrEqual(HEIGHT)
  })
})
