import { beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import {
  centerOn,
  fitToBox,
  getViewCenter,
  getVisibleBox,
  isContentOutOfView,
  MAX_ZOOM,
  MIN_ZOOM,
  nextZoomStep,
  revealBox,
  toScene,
  zoomAt,
  zoomFromWheel,
} from '../canvas/viewport'
import { boxContainsBox, type SceneBox } from '../geometry/absolute'

let canvas: fabric.Canvas

const createCanvas = (width: number, height: number) => {
  const c = new fabric.Canvas(null, { width, height })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

const addShape = (box: SceneBox) => {
  const rect = new fabric.Rect({ ...box, strokeWidth: 0 })
  canvas.add(rect)
  return rect
}

const expectPoint = (actual: { x: number; y: number }, x: number, y: number) => {
  expect(actual.x).toBeCloseTo(x)
  expect(actual.y).toBeCloseTo(y)
}

setupCanvasContext()
beforeEach(() => {
  canvas = createCanvas(800, 600)
})

describe('centerOn（位置を画面の中央に出す）', () => {
  it('指定した位置が画面の中央に来て、指定した拡大率になる', () => {
    centerOn(canvas, { x: 1000, y: -500 }, 150)
    expectPoint(getViewCenter(canvas), 1000, -500)
    expect(canvas.getZoom()).toBeCloseTo(1.5)
  })

  it('範囲を超える拡大率は、上限と下限に収める', () => {
    centerOn(canvas, { x: 0, y: 0 }, 100000)
    expect(canvas.getZoom() * 100).toBeCloseTo(MAX_ZOOM)
    centerOn(canvas, { x: 0, y: 0 }, 0)
    expect(canvas.getZoom() * 100).toBeCloseTo(MIN_ZOOM)
  })
})

describe('fitToBox（範囲の全体を表示する）', () => {
  it('大きな範囲は、縮小して全体を中央に収める', () => {
    const box = { left: 100, top: 100, width: 4000, height: 1000 }
    const percent = fitToBox(canvas, box, 100)
    expect(percent).toBeLessThan(100)
    expect(boxContainsBox(getVisibleBox(canvas), box)).toBe(true)
    expectPoint(getViewCenter(canvas), 2100, 600)
  })

  it('縦に長い範囲も、上下が切れない', () => {
    const box = { left: 0, top: 0, width: 100, height: 5000 }
    fitToBox(canvas, box, 100)
    expect(boxContainsBox(getVisibleBox(canvas), box)).toBe(true)
  })

  it('小さな範囲は、上限より大きくは拡大しない', () => {
    expect(fitToBox(canvas, { left: 0, top: 0, width: 10, height: 10 }, 100)).toBe(100)
    expectPoint(getViewCenter(canvas), 5, 5)
  })

  it('スマホのように狭い画面でも、余白で範囲がつぶれない', () => {
    canvas = createCanvas(300, 200)
    const box = { left: 0, top: 0, width: 600, height: 200 }
    fitToBox(canvas, box, 100)
    expect(getVisibleBox(canvas).width).toBeLessThan(box.width * 1.6)
    expect(boxContainsBox(getVisibleBox(canvas), box)).toBe(true)
  })

  it('大きさの無い範囲でも、上限の拡大率で中央に出す', () => {
    expect(fitToBox(canvas, { left: 50, top: 50, width: 0, height: 0 }, 200)).toBe(200)
    expectPoint(getViewCenter(canvas), 50, 50)
  })
})

describe('isContentOutOfView（描いたものが見えなくなったか）', () => {
  it('何も置いていなければ、見失っていない', () => {
    expect(isContentOutOfView(canvas)).toBe(false)
  })

  it('一部でも画面に入っていれば、見失っていない', () => {
    addShape({ left: -90, top: 10, width: 100, height: 100 })
    addShape({ left: 5000, top: 5000, width: 100, height: 100 })
    expect(isContentOutOfView(canvas)).toBe(false)
  })

  it('すべてが画面の外にあれば、見失っている', () => {
    addShape({ left: 5000, top: 5000, width: 100, height: 100 })
    expect(isContentOutOfView(canvas)).toBe(true)
  })

  it('隠した要素や、描きかけの図形だけが画面にあっても、見失っている', () => {
    addShape({ left: 5000, top: 5000, width: 100, height: 100 })
    addShape({ left: 10, top: 10, width: 100, height: 100 }).visible = false
    addShape({ left: 10, top: 10, width: 100, height: 100 }).excludeFromExport = true
    expect(isContentOutOfView(canvas)).toBe(true)
  })
})

describe('画面の移動と拡大', () => {
  it('カーソルの位置で拡大しても、その下にあるものは動かない', () => {
    centerOn(canvas, { x: 300, y: 200 }, 80)
    const pointer = { x: 120, y: 430 }
    const before = toScene(canvas, pointer)
    zoomAt(canvas, pointer, 250)
    expectPoint(toScene(canvas, pointer), before.x, before.y)
    expect(canvas.getZoom()).toBeCloseTo(2.5)
  })

  it('見えている範囲を出そうとしても、画面は動かない', () => {
    const before = [...canvas.viewportTransform!]
    revealBox(canvas, { left: 750, top: 10, width: 200, height: 50 })
    expect(canvas.viewportTransform).toEqual(before)
  })

  it('見えていない範囲を出すと、拡大率を変えずに中央へ来る', () => {
    canvas.setZoom(0.5)
    revealBox(canvas, { left: 5000, top: 3000, width: 200, height: 100 })
    expectPoint(getViewCenter(canvas), 5100, 3050)
    expect(canvas.getZoom()).toBe(0.5)
  })

  it('拡大のボタンは、いまの拡大率の次の段階へ進む', () => {
    expect(nextZoomStep(100, 1)).toBe(150)
    expect(nextZoomStep(100, -1)).toBe(75)
    expect(nextZoomStep(83, 1)).toBe(100)
    expect(nextZoomStep(83, -1)).toBe(75)
  })

  it('拡大と縮小のボタンは、上限と下限で止まる', () => {
    expect(nextZoomStep(MAX_ZOOM, 1)).toBe(MAX_ZOOM)
    expect(nextZoomStep(MIN_ZOOM, -1)).toBe(MIN_ZOOM)
  })

  it('ホイールは、上へ回すと拡大し、同じだけ下へ回すと元に戻る', () => {
    const zoomed = zoomFromWheel(100, -10)
    expect(zoomed).toBeGreaterThan(100)
    expect(zoomFromWheel(zoomed, 10)).toBeCloseTo(100)
  })

  it('マウスのホイールの大きな1目盛りでも、一気に拡大しない', () => {
    expect(zoomFromWheel(100, -120)).toBe(zoomFromWheel(100, -20))
  })
})
