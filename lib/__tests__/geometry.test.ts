import { describe, it, expect, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createArrowObject, createArrowPathData } from '../canvasUtils'
import { getLinearEndpoints, setLinearEndpoints } from '../geometry/linear'
import {
  applyResize,
  captureGeometry,
  createResizer,
  getObjectSize,
  refitGroupInPlace,
  resizeObjectTo,
  type ResizeMode,
} from '../geometry/resize'
import { setLabel } from '../label/shapeLabel'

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

// 文字・線の太さ・矢じりは、倍率を掛けても伸びない。それでも、求めた大きさちょうどにする
describe('求めた大きさに合わせる', () => {
  setupCanvasContext()

  const FONT_SIZE = 20

  // 見出し・四角・本文を縦に並べたもの。本文は、幅いっぱいで折り返す
  const makeArticle = () => {
    const text = (value: string, top: number, width: number) =>
      new fabric.Textbox(value, { left: 0, top, width, fontSize: FONT_SIZE, strokeWidth: 0 })
    const title = text('題名', 0, 40)
    const box = new fabric.Rect({ left: 0, top: 40, width: 160, height: 60, strokeWidth: 4 })
    const body = text('本文', 120, 160)
    const line = makeArrow(120, 60, 110)
    return { group: new fabric.Group([title, box, line, body]), title, box, body }
  }
  const expectSize = (obj: fabric.Object, width: number, height: number) => {
    const size = getObjectSize(obj)
    expect(size.width).toBeCloseTo(width, 1)
    expect(size.height).toBeCloseTo(height, 1)
  }

  it('文字と線を含むグループの高さや幅が、入れた値になる', () => {
    const { group, title } = makeArticle()
    const { width } = getObjectSize(group)
    resizeObjectTo(group, { height: 300 })
    expectSize(group, width, 300)
    resizeObjectTo(group, { width: 400 })
    expectSize(group, 400, 300)
    resizeObjectTo(group, { width: 250, height: 180 })
    expectSize(group, 250, 180)
    expect(title.fontSize).toBe(FONT_SIZE)
  })

  it('線の太さを保つペンの線も、入れた値になる', () => {
    const pen = new fabric.Path('M 0 0 L 100 50', { fill: '', stroke: '#111', strokeWidth: 20 })
    resizeObjectTo(pen, { width: 300 }, true)
    expect(getObjectSize(pen).width).toBeCloseTo(300, 1)
    expect(pen.strokeWidth).toBe(20)
    expect(pen.scaleX).toBeCloseTo(pen.scaleY ?? 0)
  })

  it('中の文字より小さくはならず、届く所で止まる', () => {
    const { group, title, box } = makeArticle()
    resizeObjectTo(group, { height: 1 })
    const smallest = getObjectSize(group).height
    expect(smallest).toBeGreaterThanOrEqual(title.height ?? 0)
    expect(box.height).toBeGreaterThan(0)
    // 止まった後でも、また大きくできる
    resizeObjectTo(group, { height: 200 })
    expect(getObjectSize(group).height).toBeCloseTo(200, 1)
  })

  it('文字に押されて届かない図形は、文字が収まる高さで止まり、文字を消しても変わらない', () => {
    const shape = new fabric.Rect({ width: 200, height: 100, strokeWidth: 0, data: { id: 'a' } })
    setLabel(shape, { text: '一二三四五\n六七八九十\n十一' })
    resizeObjectTo(shape, { height: 30 })
    const { height } = getObjectSize(shape)
    expect(height).toBeGreaterThan(30)
    setLabel(shape, { text: '' })
    expect(getObjectSize(shape).height).toBeCloseTo(height)
  })

  it('文字だけの要素は、高さを入れると文字の大きさごと変わる', () => {
    const title = new fabric.Textbox('題名', { width: 80, fontSize: FONT_SIZE, strokeWidth: 0 })
    const { width, height } = getObjectSize(title)
    resizeObjectTo(title, { height: height * 2 })
    expectSize(title, width * 2, height * 2)
    expect(title.fontSize).toBeCloseTo(FONT_SIZE * 2)
  })

  it('幅と高さの両方に比例で届くときは、中の画像などをゆがめない', () => {
    const makeFigure = () => {
      const picture = new fabric.Path('M 0 0 L 100 50', {
        fill: '',
        stroke: '#111',
        strokeWidth: 0,
      })
      const caption = new fabric.IText('絵より横に長い説明', { top: 60, fontSize: FONT_SIZE })
      return { picture, group: new fabric.Group([picture, caption]) }
    }
    const resized = makeFigure()
    resizeObjectTo(resized.group, { height: 120 }, true)
    // 幅は説明の文字で決まるため、幅からは、絵をどれだけ広げたか分からない
    const rebuilt = makeFigure()
    resizeObjectTo(rebuilt.group, getObjectSize(resized.group))
    expect(rebuilt.picture.scaleX).toBeCloseTo(resized.picture.scaleX ?? 0)
    expect(rebuilt.picture.scaleY).toBeCloseTo(resized.picture.scaleY ?? 0)
  })

  it('文字を入れた図形を縮めてから元の大きさへ戻すと、文字が減ったときに戻る高さも元のまま', () => {
    const shape = new fabric.Rect({ width: 100, height: 34, strokeWidth: 0, data: { id: 'a' } })
    setLabel(shape, { text: '開く' })
    const { data } = shape
    const { width, height } = getObjectSize(shape)
    const resize = createResizer(captureGeometry(shape))
    const anchor = { point: { x: 0, y: 0 }, originX: 'left', originY: 'top' }
    const sizes = [20, 25, 30, 35, height]
    sizes.forEach((h) => resize({ mode: 'resize', isUniform: false, width, height: h }, anchor))
    expect(shape.data).toEqual(data)
  })

  it('引いている間は、ほとんど1回の計算で合う', () => {
    const { group } = makeArticle()
    const resize = createResizer(captureGeometry(group))
    const { width, height } = getObjectSize(group)
    const anchor = { point: { x: 0, y: 0 }, originX: 'left', originY: 'top' }
    const refit = vi.spyOn(group, 'setCoords')
    const frames = 40
    for (let i = 1; i <= frames; i++) {
      const goal = { width: width + i * 3, height: height + i * 5 }
      resize({ ...goal, mode: 'resize', isUniform: false }, anchor)
      expectSize(group, goal.width, goal.height)
    }
    // 1回の計算につき、グループの角の位置を2回求める
    expect(refit.mock.calls.length / 2).toBeLessThan(frames * 1.5)
  })
})
