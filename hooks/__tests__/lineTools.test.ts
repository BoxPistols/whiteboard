import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useConnectors } from '@/hooks/canvas/useConnectors'
import { useLineTools } from '@/hooks/canvas/useLineTools'
import { useToolMode } from '@/hooks/canvas/useToolMode'
import { installTransformStep } from '@/lib/canvas/transformStep'
import { getScenePoints, getSceneEndpoints } from '@/lib/connectors/connectors'
import { applyObjectBehavior, applySelectionStyle } from '@/lib/editor/objectBehavior'
import { createBoxShape, type LineTool } from '@/lib/editor/shapeFactory'
import { getDrawStyle } from '@/lib/editor/drawing'
import { runCommand } from '@/lib/commands/commands'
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

const draw = (from: Point, to: Point, init?: MouseEventInit, tool: LineTool = 'line') => {
  useCanvasStore.getState().setSelectedTool(tool)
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

describe('図形から引いた線の向き', () => {
  // 四辺の点のほかを押すと、線は図形の中心 (260, 240) から出る
  const addSmall = () => addBox('box', 200, 200, 120, 80)

  // 見えている線の、始点から終点までの横と縦の長さ
  const spanOf = (line: fabric.Object) => {
    canvas.renderAll()
    const [start, end] = getSceneEndpoints(line)
    return { x: end.x - start.x, y: end.y - start.y }
  }

  const pullEnd = (line: fabric.Object, key: 'start' | 'end', to: Point, init?: MouseEventInit) => {
    canvas.setActiveObject(line)
    pointer.drag(handleOf(line, key), to, init)
    return spanOf(line)
  }

  const SHIFT = { shiftKey: true }

  it.each([
    ['中央から少し外れた所', { x: 250, y: 236 }, { x: 600, y: 240 }],
    ['離す所だけがずれているとき', { x: 260, y: 240 }, { x: 600, y: 245 }],
    ['辺の点の近く', { x: 316, y: 245 }, { x: 600, y: 245 }],
  ])('ほとんど水平に引くと、見えている線も水平になる（%s）', (_, from, to) => {
    addSmall()
    const { line } = draw(from, to)
    expect(line.data?.connect?.start?.id).toBe('box')
    expect(spanOf(line).y).toBeCloseTo(0)
  })

  it('ほとんど垂直に引くと、見えている線も垂直になる', () => {
    addSmall()
    const { line } = draw({ x: 265, y: 277 }, { x: 260, y: 600 })
    expect(line.data?.connect?.start?.side).toBe('bottom')
    expect(spanOf(line).x).toBeCloseTo(0)
  })

  it('大きな図形の縁から引いたときも、出ていく所に合わせる', () => {
    addBox('card', 300, 150, 400, 400)
    const { line } = draw({ x: 450, y: 154 }, { x: 100, y: 154 })
    expect(line.data?.connect?.start?.at).toBeDefined()
    expect(spanOf(line).y).toBeCloseTo(0)
  })

  it('回した図形から引いたときも、見えている線がまっすぐになる', () => {
    addSmall().rotate(30)
    const { line } = draw({ x: 250, y: 236 }, { x: 600, y: 236 })
    expect(line.data?.connect?.start).toEqual({ id: 'box' })
    expect(spanOf(line).y).toBeCloseTo(0)
  })

  it('Shift を押している間は、見えている線が45度刻みになる', () => {
    addSmall()
    expect(spanOf(draw({ x: 250, y: 250 }, { x: 600, y: 256 }, SHIFT).line).y).toBeCloseTo(0)
    const slant = spanOf(draw({ x: 230, y: 250 }, { x: 500, y: 520 }, SHIFT).line)
    expect(slant.x).toBeCloseTo(slant.y)
  })

  it('かぎ形の線は、折れずにまっすぐ伸びる', () => {
    addSmall()
    const { styleDefaults } = useCanvasStore.getState()
    useCanvasStore.setState({ styleDefaults: { ...styleDefaults, lineShape: 'elbow' } })
    const { line } = draw({ x: 250, y: 236 }, { x: 600, y: 236 })
    useCanvasStore.setState({ styleDefaults })
    getScenePoints(line).forEach(({ y }) => expect(y).toBeCloseTo(240))
  })

  it('同じ図形の中に引いた線は、押した所から向きを決める', () => {
    addSmall()
    const { line, ends } = draw({ x: 220, y: 250 }, { x: 300, y: 257 }, SHIFT)
    expect(line.data?.connect).toBeUndefined()
    expect(ends).toEqual([
      { x: 220, y: 250 },
      { x: 300, y: 250 },
    ])
  })

  it('横に長い図形の中では、Shift で引く下線が、図形の外へ出ない', () => {
    addBox('row', 200, 200, 400, 40)
    const { line, ends } = draw({ x: 250, y: 225 }, { x: 445, y: 240 }, SHIFT)
    expect(line.data?.connect).toBeUndefined()
    expect(ends.map(({ y }) => y)).toEqual([225, 225])
  })

  it('カードの上の図形から、カードの空いた所へ引いた線も、図形から見てまっすぐになる', () => {
    addBox('card', 100, 100, 700, 500)
    addSmall()
    const { line } = draw({ x: 250, y: 250 }, { x: 600, y: 256 }, SHIFT)
    expect(line.data?.connect).toEqual({ start: { id: 'box' } })
    expect(spanOf(line).y).toBeCloseTo(0)
  })

  it('指した所に図形があれば、向きをそろえるより、つなぐ方を先にする', () => {
    addSmall()
    addBox('other', 500, 190, 60, 35)
    const { line } = draw({ x: 230, y: 212 }, { x: 515, y: 214 }, SHIFT)
    expect(line.data?.connect).toEqual({ start: { id: 'box' }, end: { id: 'other' } })
  })

  it('グリッドに合わせているときは、離した端が線の交点に残る', () => {
    addSmall()
    useCanvasStore.setState({ gridSnapEnabled: true, gridSize: 50 })
    const { ends } = draw({ x: 250, y: 236 }, { x: 610, y: 236 })
    useCanvasStore.setState({ gridSnapEnabled: false })
    expect(ends[1]).toEqual({ x: 600, y: 250 })
  })

  it.each([
    ['ほとんど水平に', { x: 600, y: 240 }, undefined],
    ['Shift を押して', { x: 600, y: 270 }, SHIFT],
  ])('端のハンドルを引き直すときも、反対の端が出ている所に合わせる（%s）', (_, to, init) => {
    addSmall()
    const { line } = draw({ x: 250, y: 236 }, { x: 600, y: 255 })
    expect(pullEnd(line, 'end', to, init).y).toBeCloseTo(0)
  })

  it('矢じりの先は図形から少し離れるため、離れた所に合わせる', () => {
    addSmall()
    const { line } = draw({ x: 600, y: 500 }, { x: 318, y: 240 }, undefined, 'arrow')
    expect(line.data?.connect?.end?.side).toBe('right')
    expect(pullEnd(line, 'start', { x: 326, y: 500 }).x).toBeCloseTo(0)
  })
})

describe('始点だけを置いて、終点を待っているとき', () => {
  it('「元に戻す」は始点を取りやめるだけで、その前に描いたものは残す', () => {
    draw({ x: 100, y: 100 }, { x: 200, y: 100 })
    useCanvasStore.getState().saveHistory()
    const { historyIndex } = useCanvasStore.getState()
    useCanvasStore.getState().setSelectedTool('line')
    pointer.click({ x: 400, y: 400 })
    expect(canvas.getObjects()).toHaveLength(2)
    expect(runCommand('undo')).toBe(true)
    expect(canvas.getObjects()).toHaveLength(1)
    expect(useCanvasStore.getState().historyIndex).toBe(historyIndex)
    // 次のクリックは、終点ではなく、新しい始点になる
    pointer.click({ x: 500, y: 500 })
    expect(useCanvasStore.getState().layers).toHaveLength(1)
  })
})
