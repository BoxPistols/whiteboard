import { describe, it, expect } from 'vitest'
import { fabric } from 'fabric'
import { applyProperty } from '../editor/applyProperty'
import { createBoxShape, createLinear, type DrawStyle } from '../editor/shapeFactory'
import { getSceneBox, getSceneCenter, type SceneBox } from '../geometry/absolute'
import { getLinearEndpoints } from '../geometry/linear'
import { getObjectSize, resizeObjectTo, setStrokeWidth } from '../geometry/resize'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const BOX = { left: 40, top: 20, width: 200, height: 120 }

const draw = (tool: Parameters<typeof createBoxShape>[0], box = BOX) =>
  createBoxShape(tool, box, STYLE)

const expectBox = (actual: SceneBox, expected: SceneBox) => {
  expect(actual.left).toBeCloseTo(expected.left)
  expect(actual.top).toBeCloseTo(expected.top)
  expect(actual.width).toBeCloseTo(expected.width)
  expect(actual.height).toBeCloseTo(expected.height)
}

describe('setStrokeWidth（線の太さ）', () => {
  it.each(['rectangle', 'circle', 'diamond', 'triangle'] as const)(
    '%s の線を太くしても、外側の大きさと位置は変わらない',
    (tool) => {
      const shape = draw(tool)
      setStrokeWidth(shape, 12)
      expect(shape.strokeWidth).toBe(12)
      expectBox(getSceneBox(shape), BOX)
    }
  )

  it('太くしてから線を無くしても、外側の大きさと位置は変わらない', () => {
    const shape = draw('rectangle')
    setStrokeWidth(shape, 30)
    setStrokeWidth(shape, 0)
    expect(shape.strokeWidth).toBe(0)
    expectBox(getSceneBox(shape), BOX)
  })

  it('傾いた図形でも、外側の大きさと中心は変わらない', () => {
    const shape = draw('rectangle')
    shape.rotate(30)
    const center = getSceneCenter(shape)
    setStrokeWidth(shape, 12)
    expect(getObjectSize(shape)).toEqual({ width: 200, height: 120 })
    expect(getSceneCenter(shape).x).toBeCloseTo(center.x)
    expect(getSceneCenter(shape).y).toBeCloseTo(center.y)
    expect(shape.angle).toBe(30)
  })

  it('図形より太い線にしても、図形を埋めきる太さで止まり、外側の大きさは変わらない', () => {
    const small = { left: 40, top: 20, width: 10, height: 10 }
    const shape = draw('rectangle', small)
    setStrokeWidth(shape, 30)
    expectBox(getSceneBox(shape), small)
    setStrokeWidth(shape, 2)
    expect(shape.strokeWidth).toBe(2)
    expectBox(getSceneBox(shape), small)
  })

  it('線を太くしても、両端の位置は変わらない', () => {
    const line = createLinear('arrow', { x: 10, y: 20 }, { x: 110, y: 80 }, STYLE)
    setStrokeWidth(line, 10)
    const [start, end] = getLinearEndpoints(line)
    expect(line.strokeWidth).toBe(10)
    expect(start.x).toBeCloseTo(10)
    expect(start.y).toBeCloseTo(20)
    expect(end.x).toBeCloseTo(110)
    expect(end.y).toBeCloseTo(80)
  })

  it('グループの中の線をまとめて太くしても、グループと中身の外側の大きさは変わらない', () => {
    const members = [draw('rectangle'), draw('circle', { ...BOX, left: 300 })]
    const group = new fabric.Group(members)
    group.rotate(20)
    const before = [group, ...members].map(getSceneBox)
    applyProperty(group, 'strokeWidth', 16, 'light')
    expect(members.map((o) => o.strokeWidth)).toEqual([16, 16])
    ;[group, ...members].forEach((o, i) => expectBox(getSceneBox(o), before[i]))
  })

  it.each([
    ['図形', () => draw('rectangle')],
    ['線', () => createLinear('line', { x: 0, y: 0 }, { x: 100, y: 0 }, STYLE)],
  ])('破線にした%sは、太さに合わせて間隔も広がる', (_, create) => {
    const obj = create()
    applyProperty(obj, 'isDashed', true, 'light')
    setStrokeWidth(obj, 10)
    expect(obj.strokeDashArray).toEqual([30, 25])
  })
})

describe('resizeObjectTo（大きさの数値指定）', () => {
  it('大きさを変えても、左上の角と線の太さは変わらない', () => {
    const shape = draw('rectangle')
    resizeObjectTo(shape, { width: 300, height: 60 })
    expectBox(getSceneBox(shape), { left: 40, top: 20, width: 300, height: 60 })
    expect([shape.strokeWidth, shape.scaleX, shape.scaleY]).toEqual([2, 1, 1])
  })

  it('傾いた図形は、傾いたときの左上の角が動かない', () => {
    const shape = draw('rectangle')
    shape.rotate(30)
    const cornerOf = () => shape.translateToOriginPoint(shape.getCenterPoint(), 'left', 'top')
    const before = cornerOf()
    resizeObjectTo(shape, { width: 300 })
    expect(cornerOf().x).toBeCloseTo(before.x)
    expect(cornerOf().y).toBeCloseTo(before.y)
  })

  it.each(['circle', 'diamond', 'triangle'] as const)(
    '%s の比率を固定すると、高さから幅も決まる',
    (tool) => {
      const shape = draw(tool)
      resizeObjectTo(shape, { height: 60 }, true)
      const { width, height } = getObjectSize(shape)
      expect(width).toBeCloseTo(100)
      expect(height).toBeCloseTo(60)
    }
  )

  it('グループの比率を固定すると、中身も同じ割合で縮み、線の太さは変わらない', () => {
    const members = [draw('rectangle'), draw('circle', { ...BOX, left: 340 })]
    const group = new fabric.Group(members)
    resizeObjectTo(group, { width: 250 }, true)
    expectBox(getSceneBox(group), { left: 40, top: 20, width: 250, height: 60 })
    expectBox(getSceneBox(members[1]), { left: 190, top: 20, width: 100, height: 60 })
    expect(members.map((o) => o.strokeWidth)).toEqual([2, 2])
  })

  it('線は、始点と向きを変えずに長さだけが変わる', () => {
    const line = createLinear('line', { x: 0, y: 0 }, { x: 30, y: 40 }, STYLE)
    resizeObjectTo(line, { width: 100 }, true)
    const [start, end] = getLinearEndpoints(line)
    expect(start.x).toBeCloseTo(0)
    expect(start.y).toBeCloseTo(0)
    expect(end.x).toBeCloseTo(60)
    expect(end.y).toBeCloseTo(80)
  })
})

describe('右パネルで幅を変えたときの縦横比', () => {
  it('ペンの線は、はじめから比率を保つ', () => {
    const pen = new fabric.Path('M 0 0 L 100 50 L 200 0', { fill: 'transparent', strokeWidth: 0 })
    applyProperty(pen, 'width', 100, 'light')
    expect(getObjectSize(pen)).toEqual({ width: 100, height: 25 })
  })

  it('図形は、比率を固定したときだけ高さも変わる', () => {
    const shape = draw('rectangle')
    applyProperty(shape, 'width', 100, 'light')
    expect(getObjectSize(shape)).toEqual({ width: 100, height: 120 })
    shape.data = { ...shape.data, lockAspect: true }
    applyProperty(shape, 'width', 50, 'light')
    expect(getObjectSize(shape)).toEqual({ width: 50, height: 60 })
  })
})
