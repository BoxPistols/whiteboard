import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useRotationSnap } from '@/hooks/canvas/useRotationSnap'
import { useSmartResize } from '@/hooks/canvas/useSmartResize'
import { applySelectionStyle } from '@/lib/editor/objectBehavior'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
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

const makeShape = (left: number, top: number, width: number, height: number) => {
  const rect = createBoxShape('rectangle', { left, top, width, height }, STYLE)
  canvas.add(rect)
  return rect
}

const makePen = (left: number, top: number) => {
  const pen = new fabric.Path('M 0 0 L 100 50', { left, top, fill: '', stroke: '#111111' })
  canvas.add(pen)
  return pen
}

applySelectionStyle()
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
  pointer = createPointer(canvas)
  useCanvasStore.setState({ fabricCanvas: canvas, selectedTool: 'select', layers: [] })
})
afterEach(() => {
  canvas.dispose()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('角度をそろえながら回す', () => {
  // 回転のつまみを、中心のまわりに degree だけ回す
  const rotate = (
    obj: fabric.Object,
    degree: number,
    init: MouseEventInit = { shiftKey: true }
  ) => {
    canvas.setActiveObject(obj)
    const center = obj.getCenterPoint()
    const from = handleOf(obj, 'mtr')
    const radius = Math.hypot(from.x - center.x, from.y - center.y)
    const start = Math.atan2(from.y - center.y, from.x - center.x)
    pointer.down(from, init)
    for (let i = 1; i <= 10; i++) {
      const angle = start + (((degree * Math.PI) / 180) * i) / 10
      pointer.move(
        { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) },
        init
      )
    }
    pointer.up(init)
    return center
  }
  const expectTurned = (obj: fabric.Object, center: fabric.Point, angle: number) => {
    expect(obj.angle).toBeCloseTo(angle)
    expect(obj.getCenterPoint().x).toBeCloseTo(center.x)
    expect(obj.getCenterPoint().y).toBeCloseTo(center.y)
  }

  it('四角は、中心を動かさずに15度刻みになる', () => {
    renderHook(() => useRotationSnap(canvas))
    const rect = makeShape(300, 200, 200, 60)
    expectTurned(rect, rotate(rect, 92), 90)
  })

  it.each([{ metaKey: true }, { ctrlKey: true }])('%o を押していても、同じにそろう', (init) => {
    renderHook(() => useRotationSnap(canvas))
    const rect = makeShape(300, 200, 200, 60)
    expectTurned(rect, rotate(rect, 32, init), 30)
  })

  it('複数選択とグループでも、中心は動かない', () => {
    renderHook(() => useRotationSnap(canvas))
    const shapes = [makeShape(300, 200, 100, 40), makeShape(420, 280, 60, 60)]
    const selection = new fabric.ActiveSelection(shapes, { canvas })
    expectTurned(selection, rotate(selection, 47), 45)
    canvas.discardActiveObject()
    const group = new fabric.Group([makeShape(100, 100, 120, 40), makeShape(100, 160, 40, 40)])
    canvas.add(group)
    expectTurned(group, rotate(group, 32), 30)
  })
})

describe('つまみを引いて大きさを変える', () => {
  beforeEach(() => {
    renderHook(() => useSmartResize(canvas))
  })

  const pull = (obj: fabric.Object, key: string, dx: number, dy: number, init?: MouseEventInit) => {
    canvas.setActiveObject(obj)
    const from = handleOf(obj, key)
    pointer.drag(from, { x: from.x + dx, y: from.y + dy }, init)
  }

  it('太い線を含むグループも、角がポインターに付いてくる', () => {
    const pen = makePen(200, 100)
    pen.set({ strokeWidth: 20, data: { lockAspect: false } })
    const group = new fabric.Group([makeShape(100, 100, 80, 80), pen])
    canvas.add(group)
    const before = getObjectSize(group)
    pull(group, 'br', 120, 90)
    const after = getObjectSize(group)
    expect(after.width - before.width).toBeCloseTo(120, 0)
    expect(after.height - before.height).toBeCloseTo(90, 0)
    expect(pen.strokeWidth).toBe(20)
  })

  it('ペンの線を含む選択は縦横比を保ち、Shift を押している間だけ自由に変わる', () => {
    const selectWithPen = () => {
      const pen = makePen(300, 200)
      const shape = makeShape(100, 200, 100, 50)
      return { pen, shape, selection: new fabric.ActiveSelection([pen, shape], { canvas }) }
    }
    const kept = selectWithPen()
    pull(kept.selection, 'br', 100, 200)
    expect(kept.pen.scaleX).toBeCloseTo(kept.pen.scaleY ?? 0)
    expect(kept.shape.width).toBeGreaterThan(110)
    canvas.discardActiveObject()

    const free = selectWithPen()
    pull(free.selection, 'br', 0, 200, { shiftKey: true })
    expect(free.pen.scaleX).toBeCloseTo(1, 1)
    expect(free.pen.scaleY).toBeGreaterThan(2)
  })
})
