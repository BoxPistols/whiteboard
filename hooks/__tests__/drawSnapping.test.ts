import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useLineTools } from '@/hooks/canvas/useLineTools'
import { useShapeTools } from '@/hooks/canvas/useShapeTools'
import { useSmartResize } from '@/hooks/canvas/useSmartResize'
import { useToolMode } from '@/hooks/canvas/useToolMode'
import { installTransformStep } from '@/lib/canvas/transformStep'
import { getSceneEndpoints } from '@/lib/connectors/connectors'
import { applyObjectBehavior, applySelectionStyle } from '@/lib/editor/objectBehavior'
import { selectObjects } from '@/lib/editor/objectGraph'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { getSceneBox, type SceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore } from '@/lib/store'
import type { Tool } from '@/types'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer, handleOf, type Point } from '@/tests/pointer'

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

let canvas: fabric.Canvas
let pointer: ReturnType<typeof createPointer>
const store = () => useCanvasStore.getState()

setupCanvasContext()
beforeEach(() => {
  installTransformStep()
  applySelectionStyle()
  canvas = new fabric.Canvas(document.createElement('canvas'), {
    width: 1200,
    height: 900,
    preserveObjectStacking: true,
    uniformScaling: false,
    uniScaleKey: 'none',
  })
  canvas.requestRenderAll = () => canvas
  canvas.on('object:added', ({ target }) => target && applyObjectBehavior(target))
  pointer = createPointer(canvas)
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    openGroupIds: [],
    gridSnapEnabled: false,
    scaleMode: false,
  })
  renderHook(() => useToolMode(canvas))
  renderHook(() => useShapeTools(canvas))
  renderHook(() => useLineTools(canvas))
  renderHook(() => useSmartResize(canvas))
})
afterEach(() => {
  useCanvasStore.setState({ fabricCanvas: null, selectedTool: 'select', gridSnapEnabled: false })
  canvas.dispose()
})

const addBox = (left: number, top: number, width: number, height: number, id = '') => {
  const box = createBoxShape('rectangle', { left, top, width, height }, STYLE)
  if (id) box.data = { ...box.data, id }
  store().insertObjects([box], { select: false })
  return box
}

const draw = (tool: Tool, from: Point, to: Point, init?: MouseEventInit) => {
  store().setSelectedTool(tool)
  pointer.drag(from, to, init)
  return canvas.getActiveObject()!
}

const pull = (obj: fabric.Object, key: string, dx: number, dy: number, init?: MouseEventInit) => {
  canvas.setActiveObject(obj)
  const from = handleOf(obj, key)
  pointer.drag(from, { x: from.x + dx, y: from.y + dy }, init)
}

const expectBox = (obj: fabric.Object, expected: Partial<SceneBox>) => {
  const box = getSceneBox(obj)
  Object.entries(expected).forEach(([key, value]) =>
    expect(box[key as keyof SceneBox], key).toBeCloseTo(value, 1)
  )
}

describe('描くときのそろえ', () => {
  it('描き始めと描き終わりが、ほかの要素の辺にそろう', () => {
    addBox(100, 100, 120, 80)
    expectBox(draw('rectangle', { x: 400, y: 103 }, { x: 523, y: 176 }), {
      left: 400,
      top: 100,
      width: 123,
      height: 80,
    })
  })

  it('⌘ を押している間は、描いたとおりの大きさになる', () => {
    addBox(100, 100, 120, 80)
    const box = draw('rectangle', { x: 400, y: 103 }, { x: 523, y: 176 }, { metaKey: true })
    expectBox(box, { left: 400, top: 103, width: 123, height: 73 })
  })

  it('Shift を押している間は、正方形のまま1つの辺だけがそろう', () => {
    addBox(100, 100, 120, 80)
    const box = draw('rectangle', { x: 400, y: 100 }, { x: 477, y: 150 }, { shiftKey: true })
    expectBox(box, { left: 400, top: 100, width: 80, height: 80 })
  })

  it('とても小さく描いても、つぶれない', () => {
    addBox(100, 100, 300, 80)
    expectBox(draw('rectangle', { x: 400, y: 300 }, { x: 405, y: 305 }), { width: 5, height: 5 })
  })

  it('線は、どこにもつながらない端だけがそろう', () => {
    addBox(100, 100, 120, 80)
    const line = draw('line', { x: 400, y: 143 }, { x: 600, y: 177 })
    const [start, end] = getSceneEndpoints(line)
    expect(start.y).toBeCloseTo(140)
    expect(end.y).toBeCloseTo(180)
  })

  it('ほとんど横や縦に引いた線は、ほかの要素にそろえるより先に、まっすぐになる', () => {
    addBox(100, 100, 120, 80)
    const level = draw('line', { x: 400, y: 171 }, { x: 600, y: 175 })
    const [from, to] = getSceneEndpoints(level)
    expect(to.y).toBeCloseTo(from.y)
    const free = draw('line', { x: 400, y: 401 }, { x: 600, y: 405 }, { metaKey: true })
    const [a, b] = getSceneEndpoints(free)
    expect(b.y - a.y).toBeCloseTo(4)
  })

  it('カードの中に引いた線は、まわりの要素にそろえず、引いたとおりに残る', () => {
    addBox(100, 100, 120, 80)
    addBox(400, 50, 400, 300)
    const line = draw('line', { x: 450, y: 143 }, { x: 700, y: 143 })
    const [start, end] = getSceneEndpoints(line)
    expect([start.y, end.y]).toEqual([expect.closeTo(143), expect.closeTo(143)])
    const slant = getSceneEndpoints(draw('line', { x: 450, y: 143 }, { x: 700, y: 183 }))
    expect(slant[1].y).toBeCloseTo(183)
  })
})

describe('大きさを変えるときのそろえ', () => {
  it('動かしている辺だけが、ほかの要素の辺にそろう', () => {
    addBox(100, 100, 120, 80)
    const box = addBox(103, 400, 60, 70)
    pull(box, 'mr', 58, 0)
    expectBox(box, { left: 103, width: 117, height: 70 })
  })

  it('反対側の角から引いても、辺がそろう', () => {
    addBox(100, 100, 120, 80)
    const box = addBox(203, 304, 200, 70)
    pull(box, 'tl', -106, -60)
    expectBox(box, { left: 100, width: 303, top: 244, height: 130 })
  })

  it('同じ行の要素と、同じ高さになる所でも吸い付く', () => {
    addBox(100, 100, 120, 80)
    const box = addBox(400, 130, 60, 40)
    pull(box, 'mb', 0, 37)
    expectBox(box, { top: 130, height: 80 })
  })

  it('比を保つときも、辺がそろい、比は崩れない', () => {
    addBox(100, 500, 137, 80)
    const box = addBox(400, 100, 60, 30)
    addBox(900, 700, 40, 40)
    pull(box, 'br', 77, 38.5, { shiftKey: true })
    expectBox(box, { left: 400, width: 137, height: 68.5 })
  })

  it('Alt で中心から変えるときも、つかんだ辺がそろい、中心は動かない', () => {
    addBox(600, 500, 100, 80)
    const box = addBox(400, 100, 60, 80)
    pull(box, 'mr', 137, 0, { altKey: true })
    expectBox(box, { left: 260, width: 340 })
  })

  it('90度回した要素も、見えている辺がそろう', () => {
    addBox(600, 500, 100, 80)
    const box = addBox(400, 100, 200, 60)
    box.rotate(90)
    // 回した後の、下の辺
    pull(box, 'mr', 0, 267)
    const { top, height } = getSceneBox(box)
    expect(top + height).toBeCloseTo(500, 1)
  })

  it('⌘/Ctrl を押している間と、斜めに回した要素は、吸い付かない', () => {
    addBox(100, 100, 120, 80)
    const box = addBox(103, 400, 60, 70)
    pull(box, 'mr', 58, 0, { ctrlKey: true })
    expectBox(box, { width: 118 })
    const tilted = addBox(400, 400, 100, 70)
    tilted.rotate(45)
    pull(tilted, 'mr', 13, 13)
    expect(tilted.width).toBeCloseTo(100 + 13 * Math.SQRT2, 1)
  })

  it('グリッドへの吸着がオンのときは格子に合わせ、ほかの要素には吸い付かない', () => {
    useCanvasStore.setState({ gridSnapEnabled: true, gridSize: 20 })
    addBox(100, 100, 123, 80)
    const box = addBox(100, 400, 60, 70)
    pull(box, 'mr', 61, 0)
    expectBox(box, { left: 100, width: 120 })
  })
})

describe('囲むように描いた図形', () => {
  const orderOf = () => canvas.getObjects().map((o) => o.data?.id)

  it('囲んだ要素のすぐ後ろに入り、レイヤーの順番も同じになる', () => {
    addBox(100, 100, 50, 50, 'below')
    addBox(400, 300, 50, 50, 'a')
    addBox(500, 300, 50, 50, 'b')
    const card = draw('rectangle', { x: 380, y: 280 }, { x: 600, y: 380 })
    expect(orderOf()).toEqual(['below', card.data?.id, 'a', 'b'])
    expect(store().layers.map((l) => l.objectId)).toEqual(['b', 'a', card.data?.id, 'below'])
  })

  it('同じ大きさで重ねて描いたときは、隠れないよう手前に置く', () => {
    const below = draw('rectangle', { x: 400, y: 300 }, { x: 500, y: 380 })
    const above = draw('rectangle', { x: 400, y: 300 }, { x: 500, y: 380 })
    expect(orderOf()).toEqual([below.data?.id, above.data?.id])
  })

  it('写真やカードに隠れて見えない要素は、囲んだことにしない', () => {
    addBox(420, 320, 20, 20, 'hidden')
    addBox(300, 200, 500, 400, 'card')
    addBox(550, 320, 20, 20, 'shown')
    const drawn = draw('rectangle', { x: 400, y: 300 }, { x: 600, y: 380 })
    expect(orderOf()).toEqual(['hidden', 'card', drawn.data?.id, 'shown'])
  })

  it('グループにしたカードに隠れて見えない要素も、囲んだことにしない', () => {
    addBox(420, 320, 20, 20, 'hidden')
    const parts = [addBox(300, 200, 500, 400, 'face'), addBox(310, 210, 20, 20, 'mark')]
    canvas.remove(...parts)
    const card = new fabric.Group(parts, { data: { id: 'card' } })
    canvas.add(card)
    const over = draw('rectangle', { x: 400, y: 300 }, { x: 600, y: 380 })
    expect(orderOf()).toEqual(['hidden', 'card', over.data?.id])
    // 透けて見えるときは、囲んだものとして奥に入れる
    canvas.remove(over)
    card.set({ opacity: 0.5 })
    const under = draw('rectangle', { x: 400, y: 300 }, { x: 600, y: 380 })
    expect(orderOf()).toEqual([under.data?.id, 'hidden', 'card'])
  })

  it('描いている途中で囲まなくなったら、手前へ戻る', () => {
    addBox(400, 300, 50, 50, 'a')
    store().setSelectedTool('rectangle')
    pointer.down({ x: 380, y: 280 })
    pointer.move({ x: 500, y: 400 })
    expect(orderOf().at(-1)).toBe('a')
    pointer.move({ x: 420, y: 400 })
    expect(orderOf()[0]).toBe('a')
    pointer.up()
    expect(orderOf()[0]).toBe('a')
  })

  it('フレームの中で描いたときは、フレームより手前に入る', () => {
    draw('frame', { x: 300, y: 200 }, { x: 900, y: 700 })
    const frame = canvas.getObjects()[0]
    addBox(400, 300, 50, 50, 'a')
    const card = draw('rectangle', { x: 380, y: 280 }, { x: 600, y: 380 })
    expect(orderOf()).toEqual([frame.data?.id, card.data?.id, 'a'])
  })

  it('グループの中を編集しているときは、中の要素だけで決める', () => {
    const outside = addBox(420, 320, 10, 10, 'outside')
    const items = [addBox(400, 300, 50, 50, 'a'), addBox(700, 300, 50, 50, 'b')]
    selectObjects(canvas, items)
    store().groupSelection()
    store().revealObject('a')
    const card = draw('rectangle', { x: 380, y: 280 }, { x: 600, y: 380 })
    const order = orderOf()
    expect(order.indexOf(outside.data?.id)).toBeLessThan(order.indexOf(card.data?.id))
    expect(order.indexOf(card.data?.id)).toBeLessThan(order.indexOf('a'))
    expect(order.indexOf('a')).toBeLessThan(order.indexOf('b'))
  })
})
