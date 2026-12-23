import { describe, expect, it } from 'vitest'
import type { fabric } from 'fabric'
import { createBoxShape, type BoxTool, type DrawStyle } from '../editor/shapeFactory'
import { applyResize, captureGeometry, getOuterSize, resizeObjectTo } from '../geometry/resize'
import { setLabel } from '../label/shapeLabel'
import { setupCanvasContext } from '@/tests/canvasContext'

const STROKE_WIDTH = 2
const STYLE: DrawStyle = {
  defaults: {
    fill: '#ffffff',
    stroke: '#111111',
    strokeWidth: STROKE_WIDTH,
    textFill: '',
    stickyColor: '',
  },
  theme: 'light',
}
// 16px の文字の、1行目の高さと、2行目から足される高さ
const LINE_HEIGHT = 16 * 1.13
const NEXT_LINE_HEIGHT = LINE_HEIGHT * 1.3

const createShape = (height: number, text: string, tool: BoxTool = 'rectangle'): fabric.Object => {
  const obj = createBoxShape(tool, { left: 0, top: 0, width: 120, height }, STYLE)
  setLabel(obj, { text })
  return obj
}
const heightOf = (obj: fabric.Object) => getOuterSize(obj).height
const heightWith = (textHeight: number, padding: number) =>
  Math.ceil(textHeight + padding * 2) + STROKE_WIDTH

setupCanvasContext()

describe('文字を入れた図形の高さ', () => {
  it('書いて伸びるときは、上下に 10px の余白を取る', () => {
    const obj = createShape(36, '開く')
    expect(heightOf(obj)).toBe(heightWith(LINE_HEIGHT, 10))
    setLabel(obj, { text: '開く\n閉じる' })
    expect(heightOf(obj)).toBe(heightWith(LINE_HEIGHT + NEXT_LINE_HEIGHT, 10))
  })

  it('手で縮めるときは、上下 2px の余白まで詰められる', () => {
    const obj = createShape(36, '開く')
    resizeObjectTo(obj, { height: 30 })
    expect(heightOf(obj)).toBeCloseTo(30)
    resizeObjectTo(obj, { height: 5 })
    expect(heightOf(obj)).toBe(heightWith(LINE_HEIGHT, 2))
  })

  it('詰めた図形は、収まる間はその高さを保ち、足りなくなったら 10px の余白まで伸びる', () => {
    const obj = createShape(36, '開く')
    resizeObjectTo(obj, { height: 28 })
    setLabel(obj, { text: '開くよ' })
    expect(heightOf(obj)).toBeCloseTo(28)
    setLabel(obj, { text: '開くよ\n閉じる' })
    expect(heightOf(obj)).toBe(heightWith(LINE_HEIGHT + NEXT_LINE_HEIGHT, 10))
    setLabel(obj, { text: '開く' })
    expect(heightOf(obj)).toBeCloseTo(28)
  })

  it('幅だけを変えても、詰めた高さを保つ', () => {
    const obj = createShape(36, '開くよ')
    resizeObjectTo(obj, { height: 28 })
    resizeObjectTo(obj, { width: 60 })
    expect(heightOf(obj)).toBeGreaterThan(28)
    resizeObjectTo(obj, { width: 120 })
    expect(heightOf(obj)).toBeCloseTo(28)
  })

  it('広げ直した図形は、また余白を取って伸びる', () => {
    const obj = createShape(36, '開く')
    resizeObjectTo(obj, { height: 28 })
    resizeObjectTo(obj, { height: 45 })
    setLabel(obj, { text: '開く\n閉じる' })
    expect(heightOf(obj)).toBe(heightWith(LINE_HEIGHT + NEXT_LINE_HEIGHT, 10))
  })

  it.each([
    ['余白のある図形を縮めて', 36, 0.7],
    ['詰めた図形を広げて', 28, 1.5],
  ])('%sも、引いて元へ戻せば、引く前と同じに扱う', (_name, startHeight, factor) => {
    const obj = createShape(36, '開く')
    if (startHeight !== 36) resizeObjectTo(obj, { height: startHeight })
    const height = heightOf(obj)
    const { minHeight, isTight } = obj.data ?? {}

    const snap = captureGeometry(obj)
    const anchor = { point: { x: 0, y: 0 }, originX: 'left', originY: 'top' }
    applyResize(snap, 1, factor, 'resize', anchor)
    expect(heightOf(obj)).not.toBeCloseTo(height)
    applyResize(snap, 1, 1, 'resize', anchor)

    expect(heightOf(obj)).toBeCloseTo(height)
    expect(obj.data).toMatchObject({ minHeight, isTight })
  })

  it('付箋の余白は詰められない', () => {
    const obj = createShape(180, '開く', 'sticky')
    resizeObjectTo(obj, { height: 10 })
    expect(getOuterSize(obj).height).toBe(Math.ceil(LINE_HEIGHT + 16 * 2) + (obj.strokeWidth ?? 0))
  })
})
