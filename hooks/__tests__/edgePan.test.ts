import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useEdgePan } from '@/hooks/canvas/useEdgePan'
import { useMoveSnapping } from '@/hooks/canvas/useMoveSnapping'
import { useShapeTools } from '@/hooks/canvas/useShapeTools'
import { useTransformCancel } from '@/hooks/canvas/useTransformCancel'
import { usePointerTracking } from '@/hooks/usePointerTracking'
import { trackEdges } from '@/lib/canvas/edgePan'
import { internalsOf } from '@/lib/canvas/internals'
import { cancelPointerAction } from '@/lib/canvas/pointerAction'
import { getObjectSize } from '@/lib/geometry/resize'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer } from '@/tests/pointer'

const BOARD = { left: 0, top: 0, right: 800, bottom: 600 }

describe('端への近さと、画面を送る速さ', () => {
  const CENTER = { x: 400, y: 300 }

  it('端から離れている間は送らず、近いほど速く、端と外側では同じ速さになる', () => {
    const read = trackEdges(CENTER, BOARD)
    const right = [700, 776, 782, 790, 800, 900].map((x) => read({ x, y: 300 }, BOARD).x)
    expect(right.slice(0, 2)).toEqual([0, 0])
    expect(right[2]).toBeGreaterThan(0)
    expect(right[3]).toBeGreaterThan(right[2])
    expect(right[4]).toBeGreaterThan(right[3])
    expect(right[5]).toBe(right[4])
  })

  it('左と上へは反対の向きに、角へは縦横の両方に送る', () => {
    const read = trackEdges(CENTER, BOARD)
    const corner = read({ x: 0, y: 0 }, BOARD)
    expect([Math.sign(corner.x), Math.sign(corner.y)]).toEqual([-1, -1])
    expect(read({ x: 800, y: 300 }, BOARD)).toEqual({ x: -corner.x, y: 0 })
  })

  it('端の近くで押し始めたら、そこからさらに端へ寄せるまで送らない', () => {
    const read = trackEdges({ x: 786, y: 300 }, BOARD)
    expect(read({ x: 786, y: 420 }, BOARD)).toEqual({ x: 0, y: 0 })
    expect(read({ x: 796, y: 420 }, BOARD).x).toBeGreaterThan(0)
  })

  it('いったん端から離れたら、端の近くで押し始めたことは忘れる', () => {
    const read = trackEdges({ x: 796, y: 300 }, BOARD)
    read({ x: 400, y: 300 }, BOARD)
    expect(read({ x: 790, y: 300 }, BOARD).x).toBeGreaterThan(0)
  })
})

describe('ボードの端まで引く', () => {
  let canvas: fabric.Canvas
  let pointer: ReturnType<typeof createPointer>
  const view = () => canvas.viewportTransform?.slice(4)
  // 端から 10px の所
  const EDGE = { x: 790, y: 300 }

  setupCanvasContext()
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
    // 描画の予約が、テストの終了後に実行されないようにする
    canvas.requestRenderAll = () => canvas
    vi.spyOn(internalsOf(canvas).upperCanvasEl, 'getBoundingClientRect').mockReturnValue(
      BOARD as DOMRect
    )
    pointer = createPointer(canvas)
    useCanvasStore.setState({ fabricCanvas: canvas, selectedTool: 'select', layers: [] })
    renderHook(() => {
      usePointerTracking()
      useTransformCancel(canvas)
      useShapeTools(canvas)
      useMoveSnapping(canvas)
      useEdgePan(canvas)
    })
  })
  afterEach(() => {
    canvas.dispose()
    useCanvasStore.setState({ fabricCanvas: null, selectedTool: 'select' })
    vi.useRealTimers()
  })

  const put = (left: number, top: number): fabric.Rect => {
    const rect = new fabric.Rect({ left, top, width: 100, height: 80, strokeWidth: 0 })
    canvas.add(rect)
    return rect
  }
  const pull = (from = { x: 450, y: 340 }) => {
    pointer.down(from)
    pointer.move({ x: 600, y: 300 })
    pointer.move(EDGE)
  }

  it('少し待つと画面が送られ、つかんだ要素はポインターの下に付いてくる', () => {
    const rect = put(400, 300)
    pull()
    vi.advanceTimersByTime(100)
    expect(view()).toEqual([0, 0])
    vi.advanceTimersByTime(600)
    const [x, y] = view() ?? []
    expect(x).toBeLessThan(-100)
    expect(y).toBe(0)
    expect((rect.left ?? 0) + x).toBeCloseTo(740)
  })

  it('端から離れるか、離すと止まる', () => {
    put(400, 300)
    pull()
    vi.advanceTimersByTime(400)
    pointer.move({ x: 600, y: 300 })
    const moved = view()
    vi.advanceTimersByTime(400)
    expect(view()).toEqual(moved)

    pointer.move(EDGE)
    vi.advanceTimersByTime(400)
    pointer.up()
    const released = view()
    expect(released?.[0]).toBeLessThan(moved?.[0] ?? 0)
    vi.advanceTimersByTime(400)
    expect(view()).toEqual(released)
  })

  it('途中でやめると、要素も画面も、始める前に戻る', () => {
    const rect = put(400, 300)
    pull()
    vi.advanceTimersByTime(600)
    cancelPointerAction(canvas)
    vi.advanceTimersByTime(600)
    expect(view()).toEqual([0, 0])
    expect([rect.left, rect.top]).toEqual([400, 300])
  })

  it('動かし終えた後に2本の指で触れても、送った画面は戻らない', () => {
    put(400, 300)
    pull()
    vi.advanceTimersByTime(600)
    pointer.up()
    const released = view()
    // 2本同時に触れると、押したことは届かず、中止だけが届く
    cancelPointerAction(canvas)
    expect(view()).toEqual(released)
  })

  it('画面の外まで続く図形を描ける', () => {
    useCanvasStore.setState({ selectedTool: 'rectangle' })
    pull({ x: 500, y: 200 })
    vi.advanceTimersByTime(600)
    const [x] = view() ?? []
    expect(x).toBeLessThan(-100)
    expect(getObjectSize(canvas.getObjects()[0]).width).toBeCloseTo(790 - 500 - x)
  })

  it('送っている間は通り過ぎる要素に吸い付かず、止まれば、送った先の要素にそろう', () => {
    const rect = put(400, 300)
    const others = [830, 950, 1070].map((left) => put(left, 500))
    pull()
    vi.advanceTimersByTime(150)
    for (let i = 0; i < 30; i++) {
      vi.advanceTimersByTime(16)
      expect((rect.left ?? 0) + (view()?.[0] ?? 0)).toBeCloseTo(740)
    }
    pointer.move({ x: 600, y: 300 })
    vi.advanceTimersByTime(50)
    const [x] = view() ?? []
    pointer.move({ x: (others[0].left ?? 0) + x + 50 + 3, y: 300 })
    expect(rect.left).toBeCloseTo(830)
  })

  it('消しゴムと、回しているときは送らない', () => {
    const rect = put(400, 300)
    useCanvasStore.setState({ selectedTool: 'eraser' })
    pull({ x: 100, y: 100 })
    vi.advanceTimersByTime(600)
    pointer.up()
    expect(view()).toEqual([0, 0])

    useCanvasStore.setState({ selectedTool: 'select' })
    canvas.setActiveObject(rect)
    const { x, y } = (rect.oCoords as unknown as Record<string, fabric.Point>).mtr
    pull({ x, y })
    vi.advanceTimersByTime(600)
    expect(rect.angle).not.toBe(0)
    expect(view()).toEqual([0, 0])
  })
})
