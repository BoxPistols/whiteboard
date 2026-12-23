import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { objectAt } from '../canvas/hitTest'
import { isTouchedByBox } from '../canvas/marqueeTouch'
import { stringifyCanvas } from '../canvas/serialize'
import type { ConnectorEnds } from '../connectors/connectorTypes'
import { getScenePoints, rerouteAll } from '../connectors/connectors'
import { lineCrossesBox } from '../connectors/elbowRoute'
import { applyProperty, styleToRemember } from '../editor/applyProperty'
import { readObjectProps } from '../editor/objectProps'
import { createBoxShape, createLinear, type DrawStyle } from '../editor/shapeFactory'
import { getSceneBox } from '../geometry/absolute'
import { getLinearPoints, isElbow, type Point2D } from '../geometry/linear'
import { applyResize, captureGeometry } from '../geometry/resize'
import { getLineLabelArea } from '../label/lineLabel'
import { setLabel } from '../label/shapeLabel'
import { useCanvasStore } from '../store'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const ELBOW_STYLE: DrawStyle = { ...STYLE, defaults: { ...STYLE.defaults, lineShape: 'elbow' } }

let canvas: fabric.Canvas

const addBox = (id: string, left: number, top: number, width = 100, height = 60) => {
  const obj = createBoxShape('rectangle', { left, top, width, height }, STYLE)
  obj.data = { ...obj.data, id }
  canvas.add(obj)
  return obj
}

const addElbow = (from: Point2D, to: Point2D, connect?: ConnectorEnds) => {
  const line = createLinear('arrow', from, to, ELBOW_STYLE)
  if (connect) line.data = { ...line.data, connect }
  canvas.add(line)
  rerouteAll(canvas)
  return line
}

const rounded = (points: Point2D[]) => points.map((p) => [Math.round(p.x), Math.round(p.y)])

const isSquare = (points: Point2D[]) =>
  points.every(
    (p, i) =>
      i === 0 || Math.abs(p.x - points[i - 1].x) < 0.01 || Math.abs(p.y - points[i - 1].y) < 0.01
  )

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 1200, height: 900 })
  canvas.requestRenderAll = () => canvas
  vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [] })
})
afterEach(() => {
  vi.restoreAllMocks()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('かぎ形の線', () => {
  it('まっすぐな線の保存の形は変えない', () => {
    const line = createLinear('arrow', { x: 0, y: 0 }, { x: 300, y: 100 }, STYLE)
    expect(line.data).not.toHaveProperty('elbow')
    expect(readObjectProps(line).lineShape).toBe('straight')
  })

  it('形を切り替えても両端は動かず、戻すと元のパスになる', () => {
    const line = createLinear('arrow', { x: 10, y: 20 }, { x: 310, y: 120 }, STYLE)
    const before = JSON.stringify(line.toObject(['data']))
    applyProperty(line, 'lineShape', 'elbow', 'light')
    expect(rounded(getLinearPoints(line))).toEqual([
      [10, 20],
      [310, 20],
      [310, 120],
    ])
    applyProperty(line, 'lineShape', 'straight', 'light')
    expect(JSON.stringify(line.toObject(['data']))).toBe(before)
  })

  it('右パネルに長さと回転を出さず、選んだ形を次の線に引き継ぐ', () => {
    const line = createLinear('arrow', { x: 0, y: 0 }, { x: 300, y: 100 }, ELBOW_STYLE)
    expect(readObjectProps(line)).toMatchObject({
      lineShape: 'elbow',
      width: undefined,
      angle: undefined,
      left: 0,
      top: 0,
    })
    expect(styleToRemember(line, 'lineShape', 'elbow')).toEqual({ lineShape: 'elbow' })
  })

  it('3つ目の箱から1つ目へ戻る矢印は、間の箱を横切らない', () => {
    addBox('a', 0, 200)
    const middle = addBox('b', 200, 200)
    addBox('c', 400, 200)
    const line = addElbow(
      { x: 450, y: 230 },
      { x: 50, y: 230 },
      {
        start: { id: 'c' },
        end: { id: 'a' },
      }
    )
    const points = getScenePoints(line)
    expect(isSquare(points)).toBe(true)
    expect(lineCrossesBox(points, getSceneBox(middle))).toBe(false)
  })

  it('関係の無い要素を動かしても形は変わらず、つないだ図形を動かすと引き直される', () => {
    addBox('a', 0, 0)
    const b = addBox('b', 400, 300)
    const line = addElbow(
      { x: 50, y: 30 },
      { x: 450, y: 330 },
      {
        start: { id: 'a' },
        end: { id: 'b' },
      }
    )
    const before = rounded(getScenePoints(line))
    const other = addBox('other', 150, -20, 200, 500)
    rerouteAll(canvas)
    expect(rounded(getScenePoints(line))).toEqual(before)
    other.set({ left: 300 }).setCoords()
    rerouteAll(canvas)
    expect(rounded(getScenePoints(line))).toEqual(before)
    b.set({ left: (b.left ?? 0) + 50 }).setCoords()
    rerouteAll(canvas)
    expect(rounded(getScenePoints(line))).not.toEqual(before)
  })

  it('保存して開き直しても、形と道筋が変わらない', async () => {
    addBox('a', 0, 0)
    addBox('b', 400, 300)
    const line = addElbow(
      { x: 50, y: 30 },
      { x: 450, y: 330 },
      {
        start: { id: 'a', side: 'bottom' },
        end: { id: 'b', side: 'left' },
      }
    )
    const before = rounded(getScenePoints(line))
    const json = stringifyCanvas(canvas)
    await new Promise<void>((resolve) => canvas.loadFromJSON(json, () => resolve()))
    const loaded = canvas.getObjects()[2]
    expect(isElbow(loaded)).toBe(true)
    expect(rounded(getScenePoints(loaded))).toEqual(before)
    rerouteAll(canvas)
    expect(rounded(getScenePoints(loaded))).toEqual(before)
  })

  it('縁の途中につないだ端は、その図形の外側へ出る', () => {
    const a = addBox('a', 300, 100)
    addBox('b', 0, 300)
    const line = addElbow(
      { x: 400, y: 115 },
      { x: 50, y: 330 },
      {
        start: { id: 'a', at: { x: 1, y: -0.5 } },
        end: { id: 'b' },
      }
    )
    expect(lineCrossesBox(getScenePoints(line).slice(0, 2), getSceneBox(a))).toBe(false)
  })

  it('矢じりを変えても道筋を保つ', () => {
    addBox('a', 0, 0)
    addBox('b', 400, 300)
    const line = addElbow(
      { x: 50, y: 30 },
      { x: 450, y: 330 },
      {
        start: { id: 'a', side: 'right' },
        end: { id: 'b', side: 'left' },
      }
    )
    const before = rounded(getScenePoints(line))
    applyProperty(line, 'heads', 'none', 'light')
    expect(rounded(getScenePoints(line))).toEqual(before)
  })

  it('拡大縮小（K）では全体が比例し、ハンドルでの変形では線の太さを保つ', () => {
    const line = addElbow({ x: 0, y: 0 }, { x: 300, y: 100 })
    const anchor = { point: { x: 0, y: 0 }, originX: 'left', originY: 'top' }
    applyResize(captureGeometry(line), 2, 2, 'scale', anchor)
    expect(line.strokeWidth).toBe(4)
    const [first, , last] = getLinearPoints(line)
    expect(Math.round(last.x - first.x)).toBe(600)
    expect(Math.round(last.y - first.y)).toBe(200)
  })

  it('グループの中でも、横と縦だけで折れたまま広がる', () => {
    const line = createLinear('arrow', { x: 0, y: 0 }, { x: 300, y: 100 }, ELBOW_STYLE)
    const box = createBoxShape('rectangle', { left: 0, top: 200, width: 300, height: 50 }, STYLE)
    const group = new fabric.Group([line, box])
    canvas.add(group)
    const anchor = { point: { x: 0, y: 0 }, originX: 'left', originY: 'top' }
    applyResize(captureGeometry(group), 2, 1, 'resize', anchor)
    const points = getScenePoints(line)
    expect(isSquare(points)).toBe(true)
    expect(points[2].x - points[0].x).toBeCloseTo(600, 0)
    expect(line.scaleX).toBe(1)
  })

  it('折れた線の近くだけでつかめ、両端を結んだ斜めの所ではつかめない', () => {
    const line = addElbow({ x: 100, y: 100 }, { x: 500, y: 400 })
    expect(objectAt(canvas, { x: 300, y: 101 })).toBe(line)
    expect(objectAt(canvas, { x: 500, y: 250 })).toBe(line)
    expect(objectAt(canvas, { x: 300, y: 250 })).toBeNull()
    expect(isTouchedByBox(line, { left: 250, top: 200, width: 100, height: 100 })).toBe(false)
    expect(isTouchedByBox(line, { left: 450, top: 200, width: 100, height: 100 })).toBe(true)
  })

  it('文字は、いちばん長い線分の真ん中に置く', () => {
    const line = addElbow({ x: 100, y: 100 }, { x: 500, y: 200 })
    setLabel(line, { text: 'はい' })
    const area = getLineLabelArea(line)
    expect(area?.center.x).toBeCloseTo(300)
    expect(area?.center.y).toBeCloseTo(100)
    expect(area?.isOnLine).toBe(true)
  })
})
