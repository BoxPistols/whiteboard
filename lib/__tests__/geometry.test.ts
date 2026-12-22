import { describe, it, expect } from 'vitest'
import { fabric } from 'fabric'
import { createArrowObject, createArrowPathData } from '../canvasUtils'
import { getLinearEndpoints, setLinearEndpoints } from '../geometry/linear'
import {
  applyResize,
  captureGeometry,
  getObjectSize,
  refitGroupInPlace,
  resizeObjectTo,
  type ResizeMode,
} from '../geometry/resize'

const makeArrow = (length: number, x: number, y: number) =>
  createArrowObject(createArrowPathData(length), {
    left: x,
    top: y,
    stroke: '#111',
    strokeWidth: 2,
    data: { id: 'arrow', type: 'arrow' },
  })

const makeCard = () => {
  const rect = new fabric.Rect({ left: 0, top: 0, width: 200, height: 100, rx: 8, ry: 8 })
  rect.set({ strokeWidth: 0 })
  const arrow = makeArrow(160, 100, 80)
  const group = new fabric.Group([rect, arrow], { left: 0, top: 0 })
  return { group, rect, arrow }
}

const resizeBy = (obj: fabric.Object, fx: number, fy: number, mode: ResizeMode) =>
  applyResize(captureGeometry(obj), fx, fy, mode, {
    point: { x: 0, y: 0 },
    originX: 'left',
    originY: 'top',
  })

const headWidth = (arrow: fabric.Path) => {
  const path = arrow.path as unknown as [string, number, number][]
  return path[3][1] - path[2][1]
}

describe('リサイズ', () => {
  it('グループを広げても、矢じり・線幅・角丸は元の大きさのまま', () => {
    const { group, rect, arrow } = makeCard()
    resizeBy(group, 2, 2, 'resize')
    expect(getObjectSize(group)).toEqual({ width: 400, height: 200 })
    expect([rect.width, rect.height, rect.rx]).toEqual([400, 200, 8])
    expect(headWidth(arrow)).toBeCloseTo(15)
    expect([arrow.strokeWidth, arrow.scaleX, arrow.scaleY]).toEqual([2, 1, 1])
    const [a, b] = getLinearEndpoints(arrow)
    expect(b.x - a.x).toBeCloseTo(320)
  })

  it('拡大縮小モードでは、矢じり・線幅・角丸も比例する', () => {
    const { group, rect, arrow } = makeCard()
    resizeBy(group, 2, 2, 'scale')
    expect(rect.rx).toBeCloseTo(16)
    expect(arrow.strokeWidth).toBeCloseTo(4)
    expect(headWidth(arrow)).toBeCloseTo(30)
    expect(group.scaleX).toBe(1)
  })

  it('縦横比を固定すると、片方の寸法からもう片方が決まる', () => {
    const rect = new fabric.Rect({ width: 200, height: 100, strokeWidth: 0 })
    resizeObjectTo(rect, { width: 300 }, true)
    expect(getObjectSize(rect)).toEqual({ width: 300, height: 150 })
    resizeObjectTo(rect, { width: 100 })
    expect(getObjectSize(rect)).toEqual({ width: 100, height: 150 })
  })

  it('矢印の片端を動かしても、反対の端と矢じりは変わらない', () => {
    const arrow = makeArrow(100, 50, 0)
    const [start] = getLinearEndpoints(arrow)
    setLinearEndpoints(arrow, start, { x: 0, y: 200 })
    const [a, b] = getLinearEndpoints(arrow)
    expect(a.x).toBeCloseTo(0)
    expect(a.y).toBeCloseTo(0)
    expect(b.y).toBeCloseTo(200)
    expect(headWidth(arrow)).toBeCloseTo(15)
  })

  it('グループ内の要素を大きくしても、画面上の位置はずれない', () => {
    const { group, rect } = makeCard()
    const before = rect.calcTransformMatrix()
    resizeObjectTo(rect, { width: 300 })
    refitGroupInPlace(group)
    const after = rect.calcTransformMatrix()
    expect(group.width).toBeCloseTo(300)
    // 左端が固定され、中心だけが広がった分の半分動く
    expect(after[4] - before[4]).toBeCloseTo(50)
    expect(after[5]).toBeCloseTo(before[5])
  })
})
