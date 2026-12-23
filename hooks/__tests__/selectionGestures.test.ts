import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useInteractionRules } from '@/hooks/canvas/useInteractionRules'
import { useSelectionGestures } from '@/hooks/canvas/useSelectionGestures'
import { installInteractionPolicy } from '@/lib/canvas/interaction'
import { applySelectionStyle } from '@/lib/editor/objectBehavior'
import { createBoxShape, type DrawStyle } from '@/lib/editor/shapeFactory'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer } from '@/tests/pointer'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const COMMAND = { ctrlKey: true }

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
