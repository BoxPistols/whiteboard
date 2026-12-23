import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useAltDuplicate } from '@/hooks/canvas/useAltDuplicate'
import { useFrames } from '@/hooks/canvas/useFrames'
import { useLineTools } from '@/hooks/canvas/useLineTools'
import { useSmartResize } from '@/hooks/canvas/useSmartResize'
import { useTransformCancel } from '@/hooks/canvas/useTransformCancel'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { usePointerTracking } from '@/hooks/usePointerTracking'
import { cancelPointerAction } from '@/lib/canvas/pointerAction'
import { serializeCanvas } from '@/lib/canvas/serialize'
import { applyObjectBehavior, applySelectionStyle } from '@/lib/editor/objectBehavior'
import { selectObjects } from '@/lib/editor/objectGraph'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { createBoxShape, createLinear, type DrawStyle } from '@/lib/editor/shapeFactory'
import { setLabel } from '@/lib/label/shapeLabel'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer, handleOf, type Point } from '@/tests/pointer'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}

const store = () => useCanvasStore.getState()
const board = (): string => JSON.stringify(serializeCanvas(canvas).objects)
const nextTask = () => new Promise((resolve) => setTimeout(resolve))

let canvas: fabric.Canvas
let pointer: ReturnType<typeof createPointer>

const makeBox = (left = 300, top = 200) =>
  createBoxShape('rectangle', { left, top, width: 120, height: 80 }, STYLE)

const SAMPLES: Record<string, () => fabric.Object[]> = {
  四角: () => [makeBox()],
  文字の入った四角: () => {
    const box = makeBox()
    setLabel(box, { text: '幅を縮めると、図形の高さが足りなくなる文字' })
    return [box]
  },
  矢印: () => [createLinear('arrow', { x: 200, y: 200 }, { x: 320, y: 260 }, STYLE)],
  ペンの線: () => [
    new fabric.Path('M 0 0 L 100 50 L 60 90', { left: 200, top: 200, fill: '', stroke: '#111111' }),
  ],
  文字: () => [
    new fabric.Textbox('折り返す文字', { left: 200, top: 200, width: 60, fontSize: 20 }),
  ],
  グループ: () => [new fabric.Group([makeBox(), makeBox(440, 320)])],
  複数選択: () => [makeBox(), makeBox(440, 320)],
}

applySelectionStyle()
setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), {
    width: 800,
    height: 600,
    preserveObjectStacking: true,
    uniScaleKey: 'none',
  })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  canvas.on('object:added', ({ target }) => target && applyObjectBehavior(target))
  pointer = createPointer(canvas)
  useCanvasStore.setState({
    fabricCanvas: canvas,
    selectedTool: 'select',
    layers: [],
    openGroupIds: [],
    componentEdit: null,
    isUndoRedoAction: false,
  })
  store().clearHistory()
  renderHook(() => {
    usePointerTracking()
    useTransformCancel(canvas)
    useSmartResize(canvas)
    useFrames(canvas)
    useAltDuplicate(canvas)
    useLineTools(canvas)
    useKeyboardShortcuts()
  })
})
afterEach(() => {
  canvas.dispose()
  useCanvasStore.setState({ fabricCanvas: null })
})

const place = (objects: fabric.Object[]): fabric.Object => {
  store().insertObjects(objects)
  selectObjects(canvas, objects)
  store().saveHistory()
  return canvas.getActiveObject() as fabric.Object
}
const start = (from: Point, init?: MouseEventInit, by: Point = { x: 90, y: 70 }) => {
  pointer.down(from, init)
  pointer.move({ x: from.x + by.x / 2, y: from.y + by.y / 2 }, init)
  pointer.move({ x: from.x + by.x, y: from.y + by.y }, init)
}
const press = (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  window.dispatchEvent(event)
  return event
}

describe('引いている途中でやめる', () => {
  const names = Object.keys(SAMPLES)

  it.each(names)('%sは、動かしても大きさを変えても、始める前とまったく同じに戻る', (name) => {
    const target = place(SAMPLES[name]())
    const before = board()
    const { layers, history } = store()
    const handle = 'br' in target.controls ? 'br' : 'end'
    const drags: [Point, Point][] = [
      [target.getCenterPoint(), { x: 90, y: 70 }],
      [handleOf(target, handle), { x: 90, y: 70 }],
      [handleOf(target, handle), { x: -70, y: 50 }],
    ]
    for (const [from, by] of drags) {
      start(from, {}, by)
      expect(board()).not.toBe(before)
      cancelPointerAction(canvas)
      pointer.up()
      expect(board()).toBe(before)
    }
    store().saveHistory()
    expect(store().layers).toBe(layers)
    expect(store().history).toHaveLength(history.length)
    expect(selectedObjectsOf(canvas.getActiveObject() as fabric.Object)).toEqual(
      selectedObjectsOf(target)
    )
  })

  it('フレームは、中身も元の位置に戻る', () => {
    const frame = createBoxShape('frame', { left: 100, top: 100, width: 300, height: 200 }, STYLE)
    store().addFrame(frame)
    const child = makeBox(150, 150)
    store().insertObjects([child], { select: false })
    const target = place([frame])
    const before = board()
    start({ x: 120, y: 280 })
    expect([target.left, child.left]).toEqual([190, 240])
    cancelPointerAction(canvas)
    pointer.up()
    expect(board()).toBe(before)
  })
})

describe('Alt を押したドラッグをやめる', () => {
  it.each(['残す複製ができる前', '残す複製ができた後'])('%sでも、元の1つに戻る', async (when) => {
    const shape = place([makeBox()])
    const before = board()
    const { layers, history } = store()
    start(shape.getCenterPoint(), { altKey: true })
    if (when === '残す複製ができた後') {
      await nextTask()
      expect(canvas.getObjects()).toHaveLength(2)
    }
    cancelPointerAction(canvas)
    pointer.up()
    await nextTask()
    expect(board()).toBe(before)
    expect(store().layers).toBe(layers)
    store().saveHistory()
    expect(store().history).toHaveLength(history.length)
  })

  it('続けて引いたとき、先に残した複製は消えない', async () => {
    const shape = place([makeBox()])
    const from = shape.getCenterPoint()
    start(from, { altKey: true })
    pointer.up({ altKey: true })
    start(shape.getCenterPoint(), { altKey: true })
    cancelPointerAction(canvas)
    pointer.up()
    await nextTask()
    expect(canvas.getObjects().map((o) => o.left)).toEqual([300, 390])
  })
})

describe('引いている途中のキー', () => {
  it('要素を消す・複製する・動かすキーは効かず、ブラウザにも渡さない', () => {
    const shape = place([makeBox()])
    start(shape.getCenterPoint())
    const held = board()
    const events = [
      press('Delete'),
      press('d', { code: 'KeyD', ctrlKey: true }),
      press('x', { code: 'KeyX', ctrlKey: true }),
      press('ArrowRight', { code: 'ArrowRight' }),
      press('r', { code: 'KeyR' }),
    ]
    expect(events.map((e) => e.defaultPrevented)).toEqual(events.map(() => true))
    expect(board()).toBe(held)
    expect(store().selectedTool).toBe('select')
    pointer.up()
    press('Delete')
    expect(canvas.getObjects()).toHaveLength(0)
  })

  it.each([{}, { shiftKey: true }, { altKey: true }, { ctrlKey: true }])(
    'Esc は、修飾キー %o を押していてもやめる',
    (init) => {
      const shape = place([makeBox()])
      const before = board()
      start(shape.getCenterPoint(), init)
      press('Escape', init)
      pointer.up(init)
      expect(board()).toBe(before)
      expect(canvas.getActiveObject()).toBe(shape)
    }
  )

  it('1回ずつ押して引く線も、Shift で向きをそろえたまま Esc でやめる', () => {
    useCanvasStore.setState({ selectedTool: 'arrow' })
    pointer.click({ x: 200, y: 200 })
    pointer.move({ x: 320, y: 210 }, { shiftKey: true })
    expect(canvas.getObjects()).toHaveLength(1)
    press('Escape', { shiftKey: true })
    expect(canvas.getObjects()).toHaveLength(0)
  })
})
