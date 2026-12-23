import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer, handleOf, type Point } from '@/tests/pointer'
import { installTransformStep } from '../canvas/transformStep'
import { findHandle } from '../editor/handles'
import { applyObjectBehavior, applySelectionStyle } from '../editor/objectBehavior'
import { createBoxShape, createLinear, type DrawStyle } from '../editor/shapeFactory'
import { getLinearEndpoints } from '../geometry/linear'
import { useCanvasStore } from '../store'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const CORNERS = ['tl', 'tr', 'bl', 'br']

let canvas: fabric.Canvas

const add = <T extends fabric.Object>(obj: T): T => {
  canvas.add(obj)
  return obj
}
const shape = (left: number, top: number, width: number, height: number) =>
  add(createBoxShape('rectangle', { left, top, width, height }, STYLE))
const select = <T extends fabric.Object>(obj: T): T => {
  canvas.setActiveObject(obj)
  return obj
}
const visibleHandles = (obj: fabric.Object): string[] =>
  Object.keys(obj.controls).filter((key) => obj.isControlVisible(key))

applySelectionStyle()
installTransformStep()
setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), {
    width: 800,
    height: 600,
    uniformScaling: false,
    uniScaleKey: 'none',
  })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  canvas.on('object:added', ({ target }) => target && applyObjectBehavior(target))
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [] })
})
afterEach(() => {
  canvas.dispose()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('つまみをつかめる範囲', () => {
  // 枠の中心から size の範囲を、細かく押してみる
  const handlesInside = (obj: fabric.Object, width: number, height: number, isTouch: boolean) => {
    const { x, y } = obj.getCenterPoint()
    const found = new Set<string | null>()
    for (let i = -10; i <= 10; i += 1) {
      for (let j = -10; j <= 10; j += 1) {
        const at = { x: x + (i / 20.01) * width, y: y + (j / 20.01) * height }
        found.add(findHandle(obj, at, isTouch))
      }
    }
    return [...found]
  }

  it.each([
    ['マウス', false, 15],
    ['指', true, 44],
  ])('%sでは、小さく見えている要素の中のどこを押しても動かせる', (_name, isTouch, body) => {
    for (const size of [8, 16, 32, 48, 80]) {
      const square = select(shape(300, 200, size, size))
      const inside = Math.min(size, body)
      expect(handlesInside(square, inside, inside, isTouch)).toEqual([null])
      canvas.remove(square)
    }
    // 細長いものは、細い向きだけを見て決める
    const strip = select(shape(200, 200, 240, 10))
    expect(handlesInside(strip, 200, 10, isTouch)).toEqual([null])
  })

  it('どの大きさでも、見えているつまみの上ではつまみになる', () => {
    for (const [width, height] of [
      [8, 8],
      [20, 20],
      [240, 10],
      [60, 200],
      [300, 200],
    ]) {
      const obj = select(shape(200, 200, width, height).rotate(30))
      for (const key of visibleHandles(obj)) {
        expect(findHandle(obj, handleOf(obj, key), false)).toBe(key)
        expect(findHandle(obj, handleOf(obj, key), true)).toBe(key)
      }
      canvas.remove(obj)
    }
  })

  it('辺のつまみは、細く見えている間は出さない。角と回転のつまみは残す', () => {
    const always = [...CORNERS, 'mtr'].sort()
    expect(visibleHandles(shape(0, 0, 240, 10)).sort()).toEqual(always)
    expect(visibleHandles(shape(0, 0, 120, 30)).sort()).toEqual([...always, 'mb', 'mt'].sort())
    expect(visibleHandles(shape(0, 0, 100, 100))).toHaveLength(9)
    canvas.setZoom(0.1)
    expect(visibleHandles(shape(0, 0, 100, 100)).sort()).toEqual(always)
  })

  it('線の真ん中の半分は、いつも移動になる。端では端のつまみになる', () => {
    for (const length of [12, 30, 60, 150]) {
      const [from, to] = [
        { x: 200, y: 200 },
        { x: 200 + length * 0.8, y: 200 + length * 0.6 },
      ]
      const line = select(add(createLinear('arrow', from, to, STYLE)))
      const at = (t: number): Point => ({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
      })
      for (const isTouch of [false, true]) {
        for (const t of [0.26, 0.4, 0.5, 0.74]) expect(findHandle(line, at(t), isTouch)).toBeNull()
        expect(findHandle(line, handleOf(line, 'start'), isTouch)).toBe('start')
        expect(findHandle(line, handleOf(line, 'end'), isTouch)).toBe('end')
      }
      canvas.remove(line)
    }
  })

  it('指でつかめる範囲は外へ広げるが、そこに見えている別の要素は選べる', () => {
    const icon = select(shape(300, 200, 40, 40))
    expect(findHandle(icon, { x: 362, y: 190 }, true)).toBe('tr')
    shape(355, 180, 60, 60)
    expect(findHandle(icon, { x: 362, y: 190 }, true)).toBeNull()
    expect(findHandle(icon, { x: 346, y: 194 }, true)).toBe('tr')
  })

  it.each([
    ['1つ', 1],
    ['2つ', 2],
  ])('フレームを%s選んで名前を押すと、見えているつまみの上のほかは動かせる', (_name, count) => {
    const frames = [200, 400].slice(0, count).map((top) => {
      const made = createBoxShape('frame', { left: 100, top, width: 500, height: 150 }, STYLE)
      made.data = { ...made.data, name: 'A' }
      return add(made)
    })
    const frame = select(count === 1 ? frames[0] : new fabric.ActiveSelection(frames, { canvas }))
    for (const isTouch of [false, true]) {
      for (const [x, y] of [
        [102, 192],
        [110, 189],
        [350, 192],
        [350, 186],
      ]) {
        expect(findHandle(frame, { x, y }, isTouch)).toBeNull()
      }
      for (const key of ['tl', 'mt', 'tr']) {
        expect(findHandle(frame, handleOf(frame, key), isTouch)).toBe(key)
      }
    }
    expect(findHandle(frame, { x: 92, y: 192 }, true)).toBe('tl')
    expect(findHandle(frame, { x: 600, y: 190 }, true)).toBe('tr')
  })
})

describe('つかんでから動かし始めるまで', () => {
  let pointer: ReturnType<typeof createPointer>
  let changes = 0
  beforeEach(() => {
    pointer = createPointer(canvas)
    changes = 0
    canvas.on('object:modified', () => {
      changes += 1
    })
  })

  it('3px までの揺れでは何も変えない。越えたら追いつき、戻しても動き続ける', () => {
    const rect = shape(300, 200, 100, 80)
    const from = rect.getCenterPoint()
    pointer.drag(from, { x: from.x + 3, y: from.y })
    expect([rect.left, rect.top, changes]).toEqual([300, 200, 0])
    pointer.down(from)
    pointer.move({ x: from.x + 4, y: from.y })
    expect(rect.left).toBe(304)
    pointer.move({ x: from.x + 1, y: from.y })
    expect(rect.left).toBe(301)
    pointer.up()
    expect(changes).toBe(1)
  })

  it('つまみや線の端を軽く押しただけでは、大きさも向きも変わらない', () => {
    const rect = select(shape(300, 200, 100, 80))
    for (const key of ['br', 'mr', 'mtr']) {
      const from = handleOf(rect, key)
      pointer.drag(from, { x: from.x + 2, y: from.y - 2 })
    }
    expect([rect.scaleX, rect.scaleY, rect.angle, changes]).toEqual([1, 1, 0, 0])
    const line = select(add(createLinear('line', { x: 100, y: 100 }, { x: 200, y: 100 }, STYLE)))
    const end = handleOf(line, 'end')
    pointer.drag(end, { x: end.x + 2, y: end.y })
    expect(getLinearEndpoints(line)[1]).toEqual({ x: 200, y: 100 })
  })

  it('角の中心から外れた所をつかんでも、引いた分だけ大きさが変わる', () => {
    const rect = select(shape(300, 200, 100, 80))
    const { x, y } = handleOf(rect, 'br')
    pointer.drag({ x: x + 4, y: y + 3 }, { x: x + 54, y: y + 43 })
    expect(rect.getScaledWidth()).toBeCloseTo(150)
    expect(rect.getScaledHeight()).toBeCloseTo(120)
    const line = select(add(createLinear('line', { x: 100, y: 100 }, { x: 200, y: 100 }, STYLE)))
    const end = handleOf(line, 'end')
    pointer.drag({ x: end.x + 3, y: end.y - 3 }, { x: end.x + 43, y: end.y + 27 })
    const [, moved] = getLinearEndpoints(line)
    expect(moved.x).toBeCloseTo(240)
    expect(moved.y).toBeCloseTo(130)
  })
})
