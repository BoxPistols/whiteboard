import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useRotationSnap } from '@/hooks/canvas/useRotationSnap'
import { applySelectionStyle } from '@/lib/editor/objectBehavior'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer } from '@/tests/pointer'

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

const handleOf = (obj: fabric.Object, key: string) => {
  obj.setCoords()
  const { x, y } = (obj.oCoords as unknown as Record<string, { x: number; y: number }>)[key]
  return { x, y }
}

applySelectionStyle()
setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), {
    width: 800,
    height: 600,
    preserveObjectStacking: true,
    uniformScaling: false,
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
  const rotate = (obj: fabric.Object, degree: number) => {
    canvas.setActiveObject(obj)
    const center = obj.getCenterPoint()
    const from = handleOf(obj, 'mtr')
    const radius = Math.hypot(from.x - center.x, from.y - center.y)
    const start = Math.atan2(from.y - center.y, from.x - center.x)
    pointer.down(from, { shiftKey: true })
    for (let i = 1; i <= 10; i++) {
      const angle = start + (((degree * Math.PI) / 180) * i) / 10
      pointer.move(
        { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) },
        { shiftKey: true }
      )
    }
    pointer.up({ shiftKey: true })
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
