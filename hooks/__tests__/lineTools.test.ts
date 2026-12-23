import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useConnectors } from '@/hooks/canvas/useConnectors'
import { useLineTools } from '@/hooks/canvas/useLineTools'
import { useToolMode } from '@/hooks/canvas/useToolMode'
import { installTransformStep } from '@/lib/canvas/transformStep'
import { getSceneEndpoints } from '@/lib/connectors/connectors'
import { applyObjectBehavior, applySelectionStyle } from '@/lib/editor/objectBehavior'
import { createBoxShape } from '@/lib/editor/shapeFactory'
import { getDrawStyle } from '@/lib/editor/drawing'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer, handleOf, type Point } from '@/tests/pointer'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

let canvas: fabric.Canvas
let pointer: ReturnType<typeof createPointer>

setupCanvasContext()
beforeEach(() => {
  installTransformStep()
  applySelectionStyle()
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 1200, height: 900 })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  canvas.on('object:added', ({ target }) => target && applyObjectBehavior(target))
  pointer = createPointer(canvas)
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], openGroupIds: [] })
  renderHook(() => useToolMode(canvas))
  renderHook(() => useLineTools(canvas))
  renderHook(() => useConnectors(canvas))
})
afterEach(() => {
  useCanvasStore.setState({ fabricCanvas: null, selectedTool: 'select' })
  canvas.dispose()
})

const addBox = (id: string, left: number, top: number, width: number, height: number) => {
  const box = createBoxShape('rectangle', { left, top, width, height }, getDrawStyle())
  box.data = { ...box.data, id }
  canvas.add(box)
  return box
}

const roundedEnds = (line: fabric.Object) => {
  canvas.renderAll()
  return getSceneEndpoints(line).map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }))
}

const draw = (from: Point, to: Point, init?: MouseEventInit) => {
  useCanvasStore.getState().setSelectedTool('line')
  pointer.drag(from, to, init)
  const line = canvas.getActiveObject()!
  return { line, ends: roundedEnds(line) }
}

describe('カードや画像の上に描く線', () => {
  it('カードの中に引いた区切り線は、引いた場所に残り、どこにもつながらない', () => {
    addBox('card', 300, 150, 400, 400)
    const { line, ends } = draw({ x: 320, y: 220 }, { x: 680, y: 220 })
    expect(ends).toEqual([
      { x: 320, y: 220 },
      { x: 680, y: 220 },
    ])
    expect(line.data?.connect).toBeUndefined()
  })

  it('外から中を指した線は、指した所で終わる', () => {
    addBox('card', 300, 150, 400, 400)
    const { line, ends } = draw({ x: 100, y: 700 }, { x: 400, y: 450 })
    expect(ends[1]).toEqual({ x: 400, y: 450 })
    expect(line.data?.connect?.end?.id).toBe('card')
  })

  it('中から外へ引いた線は、描き始めた所から出る', () => {
    addBox('card', 300, 150, 400, 400)
    const { line, ends } = draw({ x: 400, y: 450 }, { x: 100, y: 700 })
    expect(ends[0]).toEqual({ x: 400, y: 450 })
    expect(line.data?.connect?.start?.id).toBe('card')
  })

  it('⌘ を押しながら引くと、つながない', () => {
    addBox('card', 300, 150, 400, 400)
    const { line } = draw({ x: 100, y: 700 }, { x: 400, y: 450 }, { metaKey: true })
    expect(line.data?.connect).toBeUndefined()
  })
})

describe('線の端を動かし直す', () => {
  const moveEnd = (line: fabric.Object, key: 'start' | 'end', ...path: Point[]) => {
    canvas.setActiveObject(line)
    const from = handleOf(line, key)
    pointer.down(from)
    path.forEach((at) => pointer.move(at))
    pointer.up()
    return roundedEnds(line)
  }

  it('反対の端がつながった図形の中へ動かすと、両方の端が外れて、置いた場所に残る', () => {
    addBox('card', 300, 150, 400, 400)
    const { line } = draw({ x: 400, y: 450 }, { x: 100, y: 700 })
    const ends = moveEnd(line, 'end', { x: 200, y: 600 }, { x: 600, y: 300 })
    expect(line.data?.connect).toBeUndefined()
    expect(ends).toEqual([
      { x: 400, y: 450 },
      { x: 600, y: 300 },
    ])
  })

  it('中に引いた線の端を中で動かしても、つながらない。外の図形へ動かすとつながる', () => {
    addBox('card', 300, 150, 400, 400)
    addBox('other', 900, 150, 100, 100)
    const { line } = draw({ x: 320, y: 220 }, { x: 500, y: 220 })
    const ends = moveEnd(line, 'end', { x: 550, y: 220 }, { x: 650, y: 220 })
    expect(line.data?.connect).toBeUndefined()
    expect(ends[1]).toEqual({ x: 650, y: 220 })
    moveEnd(line, 'end', { x: 800, y: 200 }, { x: 950, y: 200 })
    expect(line.data?.connect?.end?.id).toBe('other')
    expect(line.data?.connect?.start).toBeUndefined()
  })

  it('図形の中を通り過ぎて外へ出ると、反対の端は元のとおりつながっている', () => {
    addBox('card', 300, 150, 400, 400)
    const { line } = draw({ x: 400, y: 450 }, { x: 100, y: 700 })
    const { start } = line.data!.connect!
    moveEnd(line, 'end', { x: 500, y: 300 }, { x: 900, y: 300 })
    expect(line.data?.connect).toEqual({ start })
  })
})
