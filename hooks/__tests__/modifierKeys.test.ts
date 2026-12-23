import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useModifierKeys } from '@/hooks/canvas/useModifierKeys'
import { useRotationSnap } from '@/hooks/canvas/useRotationSnap'
import { useShapeTools } from '@/hooks/canvas/useShapeTools'
import { useSmartResize } from '@/hooks/canvas/useSmartResize'
import { usePointerTracking } from '@/hooks/usePointerTracking'
import { installTransformStep } from '@/lib/canvas/transformStep'
import { applyObjectBehavior, applySelectionStyle } from '@/lib/editor/objectBehavior'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { getSceneBox } from '@/lib/geometry/absolute'
import { getObjectSize } from '@/lib/geometry/resize'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer, handleOf } from '@/tests/pointer'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}

let canvas: fabric.Canvas
let pointer: ReturnType<typeof createPointer>

const shift = (type: 'keydown' | 'keyup') =>
  window.dispatchEvent(new KeyboardEvent(type, { key: 'Shift', shiftKey: type === 'keydown' }))
const alt = (type: 'keydown' | 'keyup') =>
  window.dispatchEvent(new KeyboardEvent(type, { key: 'Alt', altKey: type === 'keydown' }))

const select = (width = 200, height = 100): fabric.Object => {
  const rect = createBoxShape('rectangle', { left: 200, top: 200, width, height }, STYLE)
  canvas.add(rect)
  canvas.setActiveObject(rect)
  return rect
}

applySelectionStyle()
installTransformStep()
setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), {
    width: 800,
    height: 600,
    preserveObjectStacking: true,
    uniformScaling: false,
    uniScaleKey: 'none',
  })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  canvas.on('object:added', ({ target }) => target && applyObjectBehavior(target))
  pointer = createPointer(canvas)
  useCanvasStore.setState({ fabricCanvas: canvas, selectedTool: 'select', layers: [] })
  renderHook(() => {
    usePointerTracking()
    useShapeTools(canvas)
    useSmartResize(canvas)
    useRotationSnap(canvas)
    useModifierKeys(canvas)
  })
})
afterEach(() => {
  canvas.dispose()
  useCanvasStore.setState({ fabricCanvas: null, selectedTool: 'select' })
})

// 手を止めたまま、キーだけを押したり離したりする
describe('引いている途中の修飾キー', () => {
  it('四角を描く途中で Shift を押すと正方形になり、離すと戻る', () => {
    useCanvasStore.setState({ selectedTool: 'rectangle' })
    pointer.down({ x: 100, y: 100 })
    pointer.move({ x: 300, y: 150 })
    const [drawn] = canvas.getObjects()
    expect(getObjectSize(drawn)).toEqual({ width: 200, height: 50 })
    shift('keydown')
    expect(getObjectSize(drawn)).toEqual({ width: 200, height: 200 })
    shift('keyup')
    expect(getObjectSize(drawn)).toEqual({ width: 200, height: 50 })
  })

  it('大きさを変える途中で Shift を押すと元の比率になり、離すと戻る', () => {
    const rect = select()
    const from = handleOf(rect, 'br')
    pointer.down(from)
    pointer.move({ x: from.x + 100, y: from.y })
    expect(getObjectSize(rect).width / getObjectSize(rect).height).toBeCloseTo(3)
    shift('keydown')
    expect(getObjectSize(rect).width / getObjectSize(rect).height).toBeCloseTo(2)
    shift('keyup')
    expect(getObjectSize(rect).width).toBeCloseTo(300)
    expect(getObjectSize(rect).height).toBeCloseTo(100)
  })

  it('Alt を後から押しても、先に押したときと同じく中心から広がり、離すと角からに戻る', () => {
    const rect = select()
    const from = handleOf(rect, 'br')
    pointer.down(from)
    pointer.move({ x: from.x + 40, y: from.y + 20 })
    alt('keydown')
    const box = getSceneBox(rect)
    expect([box.left, box.top, box.width, box.height].map(Math.round)).toEqual([160, 180, 280, 140])
    alt('keyup')
    const back = getSceneBox(rect)
    expect([back.left, back.top, back.width, back.height].map(Math.round)).toEqual([
      200, 200, 240, 120,
    ])
    pointer.up()

    const other = select()
    pointer.drag(from, { x: from.x + 40, y: from.y + 20 }, { altKey: true })
    expect(getSceneBox(other).left).toBeCloseTo(box.left)
    expect(getSceneBox(other).width).toBeCloseTo(box.width)
  })

  it('回す途中で Shift を押すと、その場で15度刻みになる', () => {
    const rect = select()
    const from = handleOf(rect, 'mtr')
    pointer.down(from)
    pointer.move({ x: from.x - 30, y: from.y })
    const angle = rect.angle ?? 0
    expect(angle % 15).not.toBeCloseTo(0)
    shift('keydown')
    expect((rect.angle ?? 0) % 15).toBeCloseTo(0)
    shift('keyup')
    expect(rect.angle).toBeCloseTo(angle)
  })

  it('Alt を押しながら回しても、中心を軸に回る', () => {
    const rect = select()
    const { x, y } = rect.getCenterPoint()
    const from = handleOf(rect, 'mtr')
    pointer.drag(from, { x: from.x - 60, y: from.y - 20 }, { altKey: true })
    expect(rect.angle).toBeGreaterThan(5)
    expect(rect.getCenterPoint().x).toBeCloseTo(x)
    expect(rect.getCenterPoint().y).toBeCloseTo(y)
  })

  it('途中でないときは、キーを押しても何も変わらない', () => {
    const rect = select()
    pointer.down(handleOf(rect, 'br'))
    shift('keydown')
    pointer.up()
    expect(getObjectSize(rect)).toEqual({ width: 200, height: 100 })
  })
})
