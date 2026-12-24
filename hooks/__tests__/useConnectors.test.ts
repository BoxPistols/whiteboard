import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useConnectors } from '@/hooks/canvas/useConnectors'
import { getSceneEndpoints } from '@/lib/connectors/connectors'
import { createBoxShape, createLinear, type DrawStyle } from '@/lib/editor/shapeFactory'
import { setupCanvasContext } from '@/tests/canvasContext'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 0, textFill: '', stickyColor: '' },
  theme: 'light',
}

let canvas: fabric.Canvas
let shape: fabric.Object
let line: fabric.Object

const moveShapeBy = (dx: number, dy: number) => {
  shape.set({ left: shape.left! + dx, top: shape.top! + dy })
  shape.setCoords()
}

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  // 右の辺（200, 150）に、線の始まりがつながっている
  shape = createBoxShape('rectangle', { left: 100, top: 100, width: 100, height: 100 }, STYLE)
  shape.data = { ...shape.data, id: 'shape' }
  line = createLinear('line', { x: 200, y: 150 }, { x: 400, y: 150 }, STYLE)
  line.data = { ...line.data, id: 'line', connect: { start: { id: 'shape', side: 'right' } } }
  canvas.add(shape, line)
})

afterEach(() => {
  canvas.dispose()
})

describe('ボードの上でのつながった線', () => {
  it('図形が動くと、次に描くときに線が引き直される', () => {
    renderHook(() => useConnectors(canvas))
    moveShapeBy(0, 200)
    canvas.renderAll()
    const [start, end] = getSceneEndpoints(line)
    expect(start.x).toBeCloseTo(200)
    expect(start.y).toBeCloseTo(350)
    expect(end.x).toBeCloseTo(400)
    expect(end.y).toBeCloseTo(150)
  })

  it('線だけを動かすと、つながりが外れて、図形についていかなくなる', () => {
    renderHook(() => useConnectors(canvas))
    canvas.fire('object:moving', { target: line })
    expect(line.data?.connect).toBeUndefined()
    moveShapeBy(0, 200)
    canvas.renderAll()
    expect(getSceneEndpoints(line)[0].y).toBeCloseTo(150)
  })

  it('図形と線を一緒に選んで動かしても、つながりは外れない', () => {
    renderHook(() => useConnectors(canvas))
    canvas.fire('object:moving', { target: new fabric.ActiveSelection([shape, line], { canvas }) })
    expect(line.data?.connect).toEqual({ start: { id: 'shape', side: 'right' } })
  })
})
