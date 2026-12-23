import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { stringifyCanvas } from '../canvas/serialize'
import { findConnection } from '../connectors/connecting'
import type { ConnectorEnds } from '../connectors/connectorTypes'
import {
  getSceneEndpoints,
  indexTargets,
  relinkConnectors,
  rerouteAll,
  rerouteConnector,
  setConnectorEnd,
} from '../connectors/connectors'
import { createLayersFor } from '../editor/layerFactory'
import { selectObjects } from '../editor/objectGraph'
import { createBoxShape, createLinear, type BoxTool, type DrawStyle } from '../editor/shapeFactory'
import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 0, textFill: '', stickyColor: '' },
  theme: 'light',
}
// 矢じりの先と、図形の間に空く距離
const HEAD_GAP = 4

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const createCanvas = () => {
  const c = new fabric.Canvas(null, { width: 1200, height: 900 })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

const add = <T extends fabric.Object>(obj: T, id: string): T => {
  obj.data = { ...obj.data, id }
  canvas.add(obj)
  useCanvasStore.setState((s) => ({ layers: [...createLayersFor(obj), ...s.layers] }))
  return obj
}

// 中心が (x, y) にある 100×100 の図形
const addShape = (id: string, x: number, y: number, tool: BoxTool = 'rectangle') =>
  add(createBoxShape(tool, { left: x - 50, top: y - 50, width: 100, height: 100 }, STYLE), id)

const addArrow = (connect: ConnectorEnds, from: Point2D, to: Point2D, id = 'arrow') => {
  const arrow = add(createLinear('arrow', from, to, STYLE), id)
  arrow.data = { ...arrow.data, connect }
  return arrow
}

const moveTo = (obj: fabric.Object, x: number, y: number) => {
  obj.setPositionByOrigin(new fabric.Point(x, y), 'center', 'center')
  obj.setCoords()
}

const expectEnds = (obj: fabric.Object, start: Point2D, end: Point2D) => {
  const [a, b] = getSceneEndpoints(obj)
  expect(a.x).toBeCloseTo(start.x)
  expect(a.y).toBeCloseTo(start.y)
  expect(b.x).toBeCloseTo(end.x)
  expect(b.y).toBeCloseTo(end.y)
}

setupCanvasContext()
beforeEach(() => {
  canvas = createCanvas()
  vi.spyOn(fabric.Object.prototype, 'toDataURL').mockReturnValue('data:,')
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    components: [],
    componentEdit: null,
    openGroupIds: [],
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('線の端をつなぐ相手', () => {
  it('図形の中ほどに端を置くと、辺を決めずにつながる', () => {
    addShape('box', 200, 200)
    expect(findConnection(canvas, { x: 205, y: 195 })?.end).toEqual({ id: 'box' })
  })

  it.each([
    ['top', { x: 202, y: 155 }],
    ['right', { x: 247, y: 203 }],
    ['bottom', { x: 198, y: 246 }],
    ['left', { x: 153, y: 200 }],
  ] as const)('辺のまん中の近くに置くと、その辺（%s）につながる', (side, point) => {
    addShape('box', 200, 200)
    expect(findConnection(canvas, point)?.end).toEqual({ id: 'box', side })
  })

  it('図形のすぐ外側に置いてもつながり、離れるとつながらない', () => {
    addShape('box', 200, 200)
    expect(findConnection(canvas, { x: 260, y: 200 })?.end.id).toBe('box')
    expect(findConnection(canvas, { x: 280, y: 200 })).toBeNull()
  })

  it('拡大しているときは、画面で見て同じ近さでつながる', () => {
    addShape('box', 200, 200)
    canvas.setZoom(4)
    expect(findConnection(canvas, { x: 252, y: 230 })?.end.id).toBe('box')
    expect(findConnection(canvas, { x: 260, y: 230 })).toBeNull()
  })

  it('重なっているときは、手前の図形につながる', () => {
    addShape('back', 200, 200)
    addShape('front', 220, 220)
    expect(findConnection(canvas, { x: 215, y: 215 })?.end.id).toBe('front')
  })

  it('フレームは、中に置いてもつながらず、縁の近くならつながる', () => {
    add(createBoxShape('frame', { left: 0, top: 0, width: 400, height: 400 }, STYLE), 'frame')
    expect(findConnection(canvas, { x: 200, y: 200 })).toBeNull()
    expect(findConnection(canvas, { x: 398, y: 100 })?.end.id).toBe('frame')
  })

  it('ほかの線や、隠した図形にはつながらない', () => {
    add(createLinear('line', { x: 100, y: 200 }, { x: 300, y: 200 }, STYLE), 'line')
    addShape('hidden', 200, 200).visible = false
    expect(findConnection(canvas, { x: 200, y: 200 })).toBeNull()
  })

  it('グループを開いている間は、中の図形だけにつながる', () => {
    addShape('outside', 600, 200)
    selectObjects(canvas, [addShape('a', 200, 200), addShape('b', 400, 200)])
    store().groupSelection()
    store().revealObject('a')
    expect(findConnection(canvas, { x: 200, y: 200 })?.end.id).toBe('a')
    expect(findConnection(canvas, { x: 600, y: 200 })).toBeNull()
  })
})

describe('つながった線を引き直す', () => {
  it('図形を動かすと、線の端がついてきて、つながっていない端は動かない', () => {
    const box = addShape('box', 400, 100)
    const arrow = addArrow({ end: { id: 'box' } }, { x: 0, y: 100 }, { x: 300, y: 100 })
    moveTo(box, 0, 500)
    expect(rerouteAll(canvas)).toBe(true)
    expectEnds(arrow, { x: 0, y: 100 }, { x: 0, y: 450 - HEAD_GAP })
  })

  it('両端がつながった線は、図形の中心どうしを結ぶ向きで、輪郭から輪郭まで引かれる', () => {
    addShape('from', 100, 100)
    const to = addShape('to', 500, 100)
    const arrow = addArrow(
      { start: { id: 'from' }, end: { id: 'to' } },
      { x: 0, y: 0 },
      { x: 1, y: 1 }
    )
    rerouteAll(canvas)
    expectEnds(arrow, { x: 150, y: 100 }, { x: 450 - HEAD_GAP, y: 100 })
    moveTo(to, 100, 500)
    rerouteAll(canvas)
    expectEnds(arrow, { x: 100, y: 150 }, { x: 100, y: 450 - HEAD_GAP })
  })

  it('辺を決めてつないだ端は、図形がどこに動いても同じ辺につながる', () => {
    const box = addShape('box', 400, 100)
    const arrow = addArrow(
      { end: { id: 'box', side: 'top' } },
      { x: 0, y: 100 },
      { x: 300, y: 100 }
    )
    moveTo(box, 100, 600)
    rerouteAll(canvas)
    expectEnds(arrow, { x: 0, y: 100 }, { x: 100, y: 550 - HEAD_GAP })
  })

  it('矢じりの無い線は、図形の縁にぴったり付く', () => {
    addShape('box', 400, 100)
    const line = add(createLinear('line', { x: 0, y: 100 }, { x: 300, y: 100 }, STYLE), 'line')
    line.data = { ...line.data, connect: { end: { id: 'box' } } }
    rerouteAll(canvas)
    expectEnds(line, { x: 0, y: 100 }, { x: 350, y: 100 })
  })

  it('円やひし形には、四角い枠ではなく、見えている輪郭に付く', () => {
    const at = (id: string) => ({ end: { id } })
    addShape('circle', 400, 400, 'circle')
    addShape('diamond', 800, 400, 'diamond')
    const toCircle = addArrow(at('circle'), { x: 0, y: 0 }, { x: 1, y: 1 }, 'to-circle')
    const toDiamond = addArrow(at('diamond'), { x: 400, y: 0 }, { x: 1, y: 1 }, 'to-diamond')
    rerouteAll(canvas)
    const [, circleEnd] = getSceneEndpoints(toCircle)
    const [, diamondEnd] = getSceneEndpoints(toDiamond)
    // 45度の方向では、半径50の円の縁は中心から50、対角50のひし形の縁は約35.4離れる
    expect(Math.hypot(400 - circleEnd.x, 400 - circleEnd.y)).toBeCloseTo(50 + HEAD_GAP)
    expect(Math.hypot(800 - diamondEnd.x, 400 - diamondEnd.y)).toBeCloseTo(
      50 / Math.SQRT2 + HEAD_GAP
    )
  })

  it('傾いた図形の辺につないだ端は、傾きに合わせて回る', () => {
    const box = addShape('box', 400, 400)
    const arrow = addArrow(
      { start: { id: 'box', side: 'right' } },
      { x: 450, y: 400 },
      { x: 800, y: 800 }
    )
    box.rotate(90)
    rerouteAll(canvas)
    expectEnds(arrow, { x: 400, y: 450 }, { x: 800, y: 800 })
  })

  it('つながった図形どうしが重なっても、線は中心どうしを結んで残る', () => {
    addShape('from', 100, 100)
    const to = addShape('to', 500, 100)
    const arrow = addArrow(
      { start: { id: 'from' }, end: { id: 'to' } },
      { x: 150, y: 100 },
      { x: 450, y: 100 }
    )
    moveTo(to, 130, 100)
    rerouteAll(canvas)
    expectEnds(arrow, { x: 100, y: 100 }, { x: 130, y: 100 })
  })

  it('グループの中の図形につながった線も、グループを動かすとついてくる', () => {
    const inside = addShape('inside', 400, 100)
    const arrow = addArrow({ end: { id: 'inside' } }, { x: 0, y: 100 }, { x: 300, y: 100 })
    selectObjects(canvas, [inside, addShape('other', 400, 300)])
    store().groupSelection()
    const group = canvas.getActiveObject()!
    group.set({ top: (group.top ?? 0) + 200 })
    rerouteAll(canvas)
    const [, end] = getSceneEndpoints(arrow)
    expect(end.x).toBeLessThan(350)
    expect(end.y).toBeGreaterThan(200)
  })

  describe('グループの中を編集しているとき', () => {
    const groupOf = (...objects: fabric.Object[]): fabric.Object => {
      selectObjects(canvas, objects)
      store().groupSelection()
      return canvas.getActiveObject()!
    }
    // 閉じると線が動くようでは、動いた分がもう1回の取り消しになる
    const expectSettled = () => {
      const opened = stringifyCanvas(canvas)
      store().exitAllGroups()
      expect(rerouteAll(canvas)).toBe(false)
      expect(stringifyCanvas(canvas)).toBe(opened)
    }

    it.each([
      ['まっすぐな', 0],
      ['傾いた', 30],
    ])('%sグループにつながった線は、中を動かすとついてきて、閉じても動かない', (_, angle) => {
      const group = groupOf(addShape('a', 200, 200), addShape('b', 400, 200))
      group.rotate(angle)
      const connect = { end: { id: group.data!.id! } }
      const arrow = addArrow(connect, { x: 900, y: 700 }, { x: 500, y: 300 })
      rerouteAll(canvas)
      const [, before] = getSceneEndpoints(arrow)
      moveTo(store().revealObject('b')!, 300, 500)
      expect(rerouteAll(canvas)).toBe(true)
      expect(getSceneEndpoints(arrow)[1]).not.toEqual(before)
      expectSettled()
    })

    it('グループの中のグループを開いていても、それぞれにつながった線がついてくる', () => {
      const inner = groupOf(addShape('a', 200, 200), addShape('b', 400, 200))
      inner.rotate(20)
      const outer = groupOf(inner, addShape('c', 300, 400))
      const ends = [inner, outer].map((group) => ({ end: { id: group.data!.id! } }))
      const lines = ends.map((connect, i) =>
        addArrow(connect, { x: 900, y: 700 }, { x: 500, y: 300 }, `arrow-${i}`)
      )
      rerouteAll(canvas)
      const before = lines.map(getSceneEndpoints)
      moveTo(store().revealObject('a')!, 100, 40)
      rerouteAll(canvas)
      lines.forEach((line, i) => expect(getSceneEndpoints(line)).not.toEqual(before[i]))
      expectSettled()
    })

    it('中身をすべて消したグループにつながった線は、その場に残る', () => {
      const group = groupOf(addShape('a', 200, 200), addShape('b', 400, 200))
      const arrow = addArrow({ end: { id: group.data!.id! } }, { x: 900, y: 700 }, { x: 0, y: 0 })
      rerouteAll(canvas)
      const before = getSceneEndpoints(arrow)
      canvas.remove(store().revealObject('a')!, store().revealObject('b')!)
      expect(rerouteAll(canvas)).toBe(false)
      expect(getSceneEndpoints(arrow)).toEqual(before)
    })
  })

  it('動いていなければ、線を作り直さない', () => {
    addShape('box', 400, 100)
    const arrow = addArrow({ end: { id: 'box' } }, { x: 0, y: 100 }, { x: 300, y: 100 })
    const index = indexTargets(canvas)
    expect(rerouteConnector(arrow, index)).toBe(true)
    expect(rerouteConnector(arrow, index)).toBe(false)
  })
})

describe('つながりの付け外し', () => {
  it('つながった図形を消すと、線は元の場所に残り、つながりだけが外れる', () => {
    addShape('box', 400, 100)
    const arrow = addArrow({ end: { id: 'box' } }, { x: 0, y: 100 }, { x: 300, y: 100 })
    rerouteAll(canvas)
    store().removeLayers(['box'])
    expect(canvas.getObjects()).toEqual([arrow])
    expect(arrow.data?.connect).toBeUndefined()
    expectEnds(arrow, { x: 0, y: 100 }, { x: 350 - HEAD_GAP, y: 100 })
  })

  it('片方の図形だけを消すと、もう片方のつながりは残る', () => {
    addShape('from', 100, 100)
    addShape('to', 500, 100)
    const arrow = addArrow(
      { start: { id: 'from' }, end: { id: 'to' } },
      { x: 150, y: 100 },
      { x: 450, y: 100 }
    )
    store().removeLayers(['to'])
    expect(arrow.data?.connect).toEqual({ start: { id: 'from' } })
  })

  it('グループごと消すと、中の図形につながっていた線のつながりも外れる', () => {
    const inside = addShape('inside', 400, 100)
    const arrow = addArrow({ end: { id: 'inside' } }, { x: 0, y: 100 }, { x: 300, y: 100 })
    selectObjects(canvas, [inside, addShape('other', 400, 300)])
    store().groupSelection()
    store().removeLayers([canvas.getActiveObject()!.data!.id!])
    expect(arrow.data?.connect).toBeUndefined()
  })

  it('片方の端だけを別の相手につなぎ替えられる', () => {
    const arrow = addArrow({ start: { id: 'a' }, end: { id: 'b' } }, { x: 0, y: 0 }, { x: 9, y: 9 })
    setConnectorEnd(arrow, 'end', { id: 'c', side: 'top' })
    expect(arrow.data?.connect).toEqual({ start: { id: 'a' }, end: { id: 'c', side: 'top' } })
  })

  it('両方の端を自由にすると、つながりの情報を残さない', () => {
    const arrow = addArrow({ start: { id: 'a' }, end: { id: 'b' } }, { x: 0, y: 0 }, { x: 9, y: 9 })
    setConnectorEnd(arrow, 'start', undefined)
    setConnectorEnd(arrow, 'end', undefined)
    expect(arrow.data).not.toHaveProperty('connect')
  })
})

describe('要素のIDが変わったとき', () => {
  it('置き換わった先の要素に、辺の指定を保ってつなぎ直す', () => {
    const arrow = addArrow(
      { start: { id: 'other' }, end: { id: 'old', side: 'left' } },
      { x: 0, y: 0 },
      { x: 9, y: 9 }
    )
    relinkConnectors(canvas, new Set(['old']), 'new')
    expect(arrow.data?.connect).toEqual({
      start: { id: 'other' },
      end: { id: 'new', side: 'left' },
    })
  })

  it('図形と線を一緒に複製すると、複製した線は複製した図形につながる', async () => {
    const box = addShape('box', 400, 100)
    const arrow = addArrow({ end: { id: 'box' } }, { x: 0, y: 100 }, { x: 300, y: 100 })
    selectObjects(canvas, [box, arrow])
    await store().duplicateSelection()
    const copies = canvas.getObjects().filter((o) => o !== box && o !== arrow)
    const copiedArrow = copies.find((o) => o.data?.type === 'arrow')!
    const copiedBox = copies.find((o) => o.type === 'rect')!
    expect(copiedBox.data?.id).not.toBe('box')
    expect(copiedArrow.data?.connect).toEqual({ end: { id: copiedBox.data?.id } })
    expect(arrow.data?.connect).toEqual({ end: { id: 'box' } })
  })

  it('線だけを複製すると、元の図形にはつながらない', async () => {
    addShape('box', 400, 100)
    const arrow = addArrow({ end: { id: 'box' } }, { x: 0, y: 100 }, { x: 300, y: 100 })
    selectObjects(canvas, [arrow])
    await store().duplicateSelection()
    expect(canvas.getActiveObject()).not.toBe(arrow)
    expect(canvas.getActiveObject()?.data?.connect).toBeUndefined()
  })

  it('つながった図形を部品にすると、線はその部品につながる', async () => {
    const box = addShape('box', 400, 100)
    const arrow = addArrow({ end: { id: 'box' } }, { x: 0, y: 100 }, { x: 300, y: 100 })
    selectObjects(canvas, [box])
    await store().createComponentFromSelection()
    const instance = canvas.getObjects().find((o) => o.data?.type === 'instance')!
    expect(arrow.data?.connect).toEqual({ end: { id: instance.data?.id } })
  })
})
