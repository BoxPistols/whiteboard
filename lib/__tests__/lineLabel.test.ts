import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { createArrowObject, createArrowPathData } from '../canvasUtils'
import { setLinearEndpoints, type Point2D } from '../geometry/linear'
import { applyResize, captureGeometry } from '../geometry/resize'
import {
  getLineLabelArea,
  getPaintedBox,
  isOverLineLabel,
  type LineLabelArea,
} from '../label/lineLabel'
import { getLabelSize, setLabel, setLabelEditor } from '../label/shapeLabel'
import { writeTextStyle, readTextStyle } from '../text/textStyle'

// fabric は文字の幅を400pxの大きさで測り、実際の大きさに縮めて使う
const MEASURED_FONT_SIZE = 400
const FONT_SIZE = 16

// どの文字も、文字の大きさと同じ幅にして、結果を計算できるようにする
const createContext = () =>
  new Proxy(
    { measureText: (text: string) => ({ width: Array.from(text).length * MEASURED_FONT_SIZE }) },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}), set: () => true }
  ) as unknown as CanvasRenderingContext2D

const arrow = (start: Point2D, end: Point2D, text?: string): fabric.Path => {
  const obj = createArrowObject(createArrowPathData(100), {
    strokeWidth: 2,
    data: { id: 'arrow', type: 'arrow' },
  })
  setLinearEndpoints(obj, start, end)
  if (text) setLabel(obj, { text })
  return obj
}

const areaOf = (obj: fabric.Object): LineLabelArea => {
  const area = getLineLabelArea(obj)
  if (!area) throw new Error('文字の範囲がない')
  return area
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(createContext as never)
})
afterEach(() => vi.restoreAllMocks())

describe('線の上の文字の置き場所', () => {
  it('文字が無い線には、文字の範囲が無い', () => {
    expect(getLineLabelArea(arrow({ x: 0, y: 0 }, { x: 300, y: 0 }))).toBeNull()
  })

  it('十分に長い線では、中央に置いて線を切る', () => {
    const area = areaOf(arrow({ x: 0, y: 0 }, { x: 300, y: 100 }, 'はい'))
    expect(area.isOnLine).toBe(true)
    expect(area.center).toEqual({ x: 150, y: 50 })
  })

  it('短い横向きの線では、向きによらず線の上側に置く', () => {
    const right = areaOf(arrow({ x: 0, y: 0 }, { x: 60, y: 0 }, 'はい'))
    const left = areaOf(arrow({ x: 60, y: 0 }, { x: 0, y: 0 }, 'はい'))
    ;[right, left].forEach((area) => {
      expect(area.isOnLine).toBe(false)
      expect(area.center.x).toBeCloseTo(30)
      expect(area.center.y + area.halfHeight).toBeLessThan(0)
    })
  })

  it('短い縦向きの線では、向きによらず線の右側に置く', () => {
    const down = areaOf(arrow({ x: 0, y: 0 }, { x: 0, y: 40 }, 'はい'))
    const up = areaOf(arrow({ x: 0, y: 40 }, { x: 0, y: 0 }, 'はい'))
    ;[down, up].forEach((area) => {
      expect(area.isOnLine).toBe(false)
      expect(area.center.y).toBeCloseTo(20)
      expect(area.center.x - area.halfWidth).toBeGreaterThan(0)
    })
  })

  it('長い文は折り返し、短い文は書いた長さの幅になる', () => {
    const long = arrow({ x: 0, y: 0 }, { x: 900, y: 0 }, 'あ'.repeat(30))
    const short = arrow({ x: 0, y: 0 }, { x: 900, y: 0 }, 'はい')
    expect(getLabelSize(long)?.width).toBe(FONT_SIZE * 12)
    expect(getLabelSize(short)?.width).toBe(FONT_SIZE * 2 + 1)
  })

  it('傾けたグループの中でも、文字の範囲は水平のまま線の中央にある', () => {
    const obj = arrow({ x: 0, y: 0 }, { x: 300, y: 0 }, 'はい')
    const { halfWidth, halfHeight } = areaOf(obj)
    const group = new fabric.Group([
      obj,
      new fabric.Rect({ left: 0, top: 100, width: 300, height: 10 }),
    ])
    group.rotate(90)
    const area = areaOf(obj)
    expect(area.halfWidth).toBeCloseTo(halfWidth)
    expect(area.halfHeight).toBeCloseTo(halfHeight)
    const { x, y } = fabric.util.transformPoint(
      new fabric.Point(0, 0),
      obj.calcTransformMatrix() as number[]
    )
    expect(area.center.x).toBeCloseTo(x)
    expect(area.center.y).toBeCloseTo(y)
  })
})

describe('線の上の文字の当たりと大きさ', () => {
  it('線から離れた文字の端も、線の一部として選べる', () => {
    const obj = arrow({ x: 0, y: 0 }, { x: 300, y: 0 }, 'はい')
    const { halfWidth, halfHeight } = areaOf(obj)
    expect(isOverLineLabel(obj, { x: 150 + halfWidth - 1, y: halfHeight - 1 })).toBe(true)
    expect(isOverLineLabel(obj, { x: 150 + halfWidth + 1, y: 0 })).toBe(false)
    expect(isOverLineLabel(obj, { x: 150, y: halfHeight + 1 })).toBe(false)
  })

  it('描かれる範囲には、線からはみ出す文字を含める', () => {
    const plain = getPaintedBox(arrow({ x: 0, y: 0 }, { x: 60, y: 0 }))
    const labelled = arrow({ x: 0, y: 0 }, { x: 60, y: 0 }, '短い線の説明')
    const box = getPaintedBox(labelled)
    expect(box.top).toBeLessThan(plain.top)
    expect(box.width).toBeGreaterThan(plain.width)
    expect(getPaintedBox(new fabric.Group([labelled])).top).toBeCloseTo(box.top)
  })

  it('書いている間は、入力欄の大きさに合わせる', () => {
    const obj = arrow({ x: 0, y: 0 }, { x: 300, y: 0 })
    setLabelEditor(obj, { width: 80, height: 40 } as fabric.Textbox)
    expect(getLabelSize(obj)).toEqual({ width: 80, height: 40 })
    setLabelEditor(obj, null)
    expect(getLabelSize(obj)).toBeNull()
  })

  it('長さを変えても文字の大きさは変わらず、拡大縮小では一緒に変わる', () => {
    const obj = arrow({ x: 0, y: 0 }, { x: 300, y: 0 }, 'はい')
    const anchor = { point: { x: 0, y: 0 }, originX: 'left', originY: 'center' }
    applyResize(captureGeometry(obj), 2, 1, 'resize', anchor)
    expect(obj.data?.label?.fontSize).toBe(16)
    applyResize(captureGeometry(obj), 2, 2, 'scale', anchor)
    expect(obj.data?.label).toMatchObject({ text: 'はい', fontSize: 32 })
  })
})

describe('線の上の文字の書式', () => {
  it('文字の無い線は書式を持たず、まとめて変えたときも付かない', () => {
    const obj = arrow({ x: 0, y: 0 }, { x: 300, y: 0 })
    expect(readTextStyle(obj)).toBeNull()
    writeTextStyle(obj, { fontSize: 24 }, 'light')
    expect(obj.data?.label).toBeUndefined()
  })

  it('文字のある線は、図形の中の文字と同じように書式を変えられる', () => {
    const obj = arrow({ x: 0, y: 0 }, { x: 300, y: 0 }, 'はい')
    writeTextStyle(obj, { fontSize: 24, bold: true, textFill: '#ff0000' }, 'light')
    expect(readTextStyle(obj)).toMatchObject({
      text: 'はい',
      fontSize: 24,
      bold: true,
      textFill: '#ff0000',
      textAlign: 'center',
    })
  })
})
