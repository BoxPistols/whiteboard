import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useGroupEditing } from '@/hooks/canvas/useGroupEditing'
import { useInteractionRules } from '@/hooks/canvas/useInteractionRules'
import { useSelectionGestures } from '@/hooks/canvas/useSelectionGestures'
import { installInteractionPolicy } from '@/lib/canvas/interaction'
import { getSceneEndpoints } from '@/lib/connectors/connectors'
import { applySelectionStyle } from '@/lib/editor/objectBehavior'
import { createLayersFor } from '@/lib/editor/layerFactory'
import { createBoxShape, createLinear, type DrawStyle } from '@/lib/editor/shapeFactory'
import { createFrame } from '@/lib/frames/frames'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer } from '@/tests/pointer'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const COMMAND = { ctrlKey: true }
const SHIFT = { shiftKey: true }

let canvas: fabric.Canvas
let pointer: ReturnType<typeof createPointer>

const makeShape = (left: number): fabric.Object => {
  const box = { left, top: 200, width: 100, height: 100 }
  const shape = createBoxShape('rectangle', box, STYLE)
  shape.data = { ...shape.data, id: `shape-${left}` }
  return shape
}
const put = (left: number): fabric.Object => {
  const shape = makeShape(left)
  canvas.add(shape)
  return shape
}
// left に置いた図形の中央
const at = (left: number) => ({ x: left + 50, y: 250 })

applySelectionStyle()
installInteractionPolicy()
setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), {
    width: 800,
    height: 600,
    preserveObjectStacking: true,
  })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  pointer = createPointer(canvas)
  useCanvasStore.setState({
    fabricCanvas: canvas,
    selectedTool: 'select',
    layers: [],
    openGroupIds: [],
  })
  renderHook(() => {
    useInteractionRules(canvas)
    useGroupEditing(canvas)
    useSelectionGestures(canvas)
  })
})
afterEach(() => {
  canvas.dispose()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('⌘/Ctrl を押しながらのクリック', () => {
  it('グループでも部品でもない要素は、選択に足し引きする', () => {
    const [a, b, c] = [100, 250, 400].map(put)
    pointer.click(at(100))
    pointer.click(at(250), COMMAND)
    pointer.click(at(400), COMMAND)
    expect(canvas.getActiveObjects()).toEqual([a, b, c])
    pointer.click(at(250), COMMAND)
    expect(canvas.getActiveObjects()).toEqual([a, c])
    pointer.click(at(100), COMMAND)
    pointer.click(at(400), COMMAND)
    expect(canvas.getActiveObjects()).toEqual([])
  })

  it('部品は、これまでどおりそれだけを選ぶ', () => {
    put(100)
    const instance = new fabric.Group([makeShape(400)], { data: { id: 'part', type: 'instance' } })
    canvas.add(instance)
    pointer.click(at(100))
    pointer.click(at(400), COMMAND)
    expect(canvas.getActiveObjects()).toEqual([instance])
  })

  it('ロックした要素は足さない', () => {
    put(100)
    const locked = put(250)
    locked.set({ selectable: false })
    pointer.click(at(100))
    pointer.click(at(250), COMMAND)
    expect(canvas.getActiveObjects()).not.toContain(locked)
  })

  it('要素の上から引くと、動かさずに囲んで選ぶ', () => {
    const [, b, c] = [100, 250, 400].map(put)
    pointer.click(at(100))
    pointer.drag(at(250), { x: 480, y: 290 }, COMMAND)
    expect(new Set(canvas.getActiveObjects())).toEqual(new Set([b, c]))
    canvas.discardActiveObject()
    expect(b.left).toBeCloseTo(250)
  })
})

describe('まとめて選んだものの、選択の枠の外に出ている所', () => {
  const putLine = (y: number): fabric.Object => {
    const line = createLinear('line', { x: 100, y }, { x: 300, y }, STYLE)
    canvas.add(line)
    return line
  }
  // 横線のすぐ下。2本の線を囲む枠の外になる
  const below = { x: 140, y: 304 }
  let lines: fabric.Object[]
  beforeEach(() => {
    lines = [200, 300].map(putLine)
    pointer.click({ x: 140, y: 200 })
    pointer.click(below, SHIFT)
    expect(canvas.getActiveObjects()).toEqual(lines)
  })

  it('そこから引くと、選んだもの全体が動く', () => {
    pointer.drag(below, { x: below.x + 50, y: below.y + 40 })
    expect(canvas.getActiveObjects()).toEqual(lines)
    const starts = lines.map((line) => getSceneEndpoints(line)[0])
    expect(starts.map(({ x, y }) => [Math.round(x), Math.round(y)])).toEqual([
      [150, 240],
      [150, 340],
    ])
  })

  it('押すだけなら、その1つを選び直す。Shift を押していれば、選択から外す', () => {
    pointer.click(below, SHIFT)
    expect(canvas.getActiveObjects()).toEqual([lines[0]])
    pointer.click(below, SHIFT)
    pointer.click(below)
    expect(canvas.getActiveObjects()).toEqual([lines[1]])
  })
})

describe('Shift を押しながら、選び足す途中で外したとき', () => {
  it('何もない所を押しただけなら、選んでいたものが残る', () => {
    const [a, b] = [put(100), put(300)]
    pointer.click(at(100))
    pointer.click(at(300), SHIFT)
    pointer.click({ x: 600, y: 450 }, SHIFT)
    expect(new Set(canvas.getActiveObjects())).toEqual(new Set([a, b]))
    pointer.click({ x: 600, y: 450 })
    expect(canvas.getActiveObjects()).toEqual([])
  })

  it('開いていたグループの外なら、グループを閉じ、中のものは選ばない', () => {
    const group = new fabric.Group([makeShape(100), makeShape(300)], { data: { id: 'group' } })
    canvas.add(group)
    useCanvasStore.getState().enterGroup(group)
    pointer.click(at(100))
    pointer.click(at(300), SHIFT)
    expect(canvas.getActiveObjects()).toHaveLength(2)
    pointer.click({ x: 600, y: 450 }, SHIFT)
    expect(useCanvasStore.getState().openGroupIds).toEqual([])
    expect(canvas.getActiveObjects()).toEqual([])
    pointer.click(at(100))
    expect(canvas.getActiveObjects().map((o) => o.data?.id)).toEqual(['group'])
  })
})

describe('中身のあるフレームの、空いた所を押したとき', () => {
  const EMPTY = { x: 500, y: 450 }

  it.each([
    ['少しも動かさなくても', EMPTY],
    ['手が揺れても', { x: EMPTY.x + 2, y: EMPTY.y }],
  ])('%s、フレームを選ぶ', (_, end) => {
    const box = { left: 50, top: 150, width: 600, height: 350 }
    const frame = createFrame(box, 'フレーム', 'light')
    frame.data = { ...frame.data, id: 'frame' }
    canvas.add(frame)
    const inside = put(100)
    useCanvasStore.setState({
      layers: [
        ...createLayersFor(inside).map((l) => ({ ...l, parentId: 'frame-layer' })),
        ...createLayersFor(frame).map((l) => ({ ...l, id: 'frame-layer' })),
      ],
    })
    pointer.down(EMPTY)
    if (end !== EMPTY) pointer.move(end)
    pointer.up()
    expect(canvas.getActiveObjects()).toEqual([frame])
  })
})
