import { fabric } from 'fabric'
import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
import { getSceneEndpoints, rerouteAll } from '../connectors/connectors'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

const addBox = (id: string, left: number) =>
  board.shape(id, { left, top: 0, width: 100, height: 50 })
// 左の要素の右辺から、右の要素の左辺へ引いた矢印
const addArrow = (id: string, from: string, to: string) => {
  const arrow = board.arrow(id, [100, 25], [300, 25])
  arrow.data = {
    ...arrow.data,
    connect: { start: { id: from, side: 'right' }, end: { id: to, side: 'left' } },
  }
  return arrow
}
const endsOf = (obj: fabric.Object) => {
  rerouteAll(board.canvas)
  return getSceneEndpoints(obj).map(({ x, y }) => [Math.round(x), Math.round(y)])
}
const objectIds = () => board.canvas.getObjects().map((o) => o.data?.id)

describe('図形につながる線と、部品にする操作', () => {
  it('両端をつないだ図形だけを選んで部品にすると、間の矢印も部品に入り、一緒に動く', async () => {
    addBox('a', 0)
    addBox('b', 300)
    const before = endsOf(addArrow('line', 'a', 'b'))
    await board.create('a', 'b')
    const placed = board.active()
    expect(objectIds()).toEqual([placed.data?.id])
    expect(store().layers).toHaveLength(1)

    const [a, b, line] = childrenOf(placed)
    expect(line.data?.connect).toEqual({
      start: { id: a.data?.nodeId, side: 'right' },
      end: { id: b.data?.nodeId, side: 'left' },
    })
    expect(endsOf(line)).toEqual(before)
    placed.set({ top: placed.top! + 200 }).setCoords()
    expect(endsOf(line)).toEqual(before.map(([x, y]) => [x, y + 200]))
  })

  it('片方の端だけがつながっている線は、部品の外に残り、部品につながる', async () => {
    addBox('a', 0)
    addBox('b', 150)
    addBox('other', 300)
    const line = addArrow('line', 'a', 'other')
    await board.create('a', 'b')
    const { id } = board.active().data!
    expect(childrenOf(board.active())).toHaveLength(2)
    expect(line.data?.connect).toEqual({
      start: { id, side: 'right' },
      end: { id: 'other', side: 'left' },
    })
  })

  it('グループの中の図形につないだ線は、グループを部品にすると、その部品につながる', async () => {
    addBox('a', 0)
    addBox('b', 0)
    addBox('other', 300)
    const line = addArrow('line', 'a', 'other')
    board.select('a', 'b')
    store().groupSelection()
    await board.create(board.active().data!.id!)
    expect(line.data?.connect?.start).toEqual({ id: board.active().data?.id, side: 'right' })
  })

  it('グループの中の図形どうしをつなぐ線は、グループの外にあっても、一緒に部品に入る', async () => {
    addBox('a', 0)
    addBox('b', 300)
    addArrow('line', 'a', 'b')
    board.select('a', 'b')
    store().groupSelection()
    const definition = await board.create(board.active().data!.id!)
    expect(objectIds()).toEqual([board.active().data?.id])
    expect(definition.node.objects?.map((o) => o.type)).toEqual(['group', 'path'])
  })

  it('一緒に入れた線が手前にあっても、間にあった要素は、部品の手前に見えたまま残る', async () => {
    addBox('back', 0)
    addBox('a', 0)
    addBox('b', 300)
    addBox('note', 0)
    addArrow('line', 'a', 'b')
    addBox('front', 0)
    await board.create('a', 'b')
    expect(objectIds()).toEqual(['back', board.active().data?.id, 'note', 'front'])
  })

  it('ほかのグループの中にあって部品に入れられない線は、つながりを外して、その場に残す', async () => {
    addBox('a', 0)
    addBox('b', 300)
    const line = addArrow('line', 'a', 'b')
    addBox('other', 0)
    board.select('line', 'other')
    store().groupSelection()
    const before = endsOf(line)
    await board.create('a', 'b')
    expect(line.data?.connect).toBeUndefined()
    expect(endsOf(line)).toEqual(before)
  })
})

describe('同じ部品をいくつもまとめたとき', () => {
  it('中の線は、それぞれの部品の中の図形につながったまま動かない', async () => {
    addBox('a', 0)
    addBox('b', 300)
    addArrow('line', 'a', 'b')
    const definition = await board.create('a', 'b')
    await store().insertInstance(definition.id, { x: 200, y: 325 })
    const lineOf = (instance: fabric.Object) => childrenOf(instance).find((o) => !!o.data?.connect)!
    const before = board.instances().map((o) => endsOf(lineOf(o)))
    expect(before[0]).not.toEqual(before[1])
    board.select(...board.instances().map((o) => o.data!.id!))
    store().groupSelection()
    expect(childrenOf(board.active()).map((o) => endsOf(lineOf(o)))).toEqual(before)
  })
})
