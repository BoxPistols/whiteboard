import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { readBoard } from '../canvas/boardRecord'
import { serializeCanvas } from '../canvas/serialize'
import { runCommand } from '../commands/commands'
import type { FrameLayout } from '../frames/frameTypes'
import { DEFAULT_LAYOUT, getFrameMembers } from '../frames/frames'
import { selectObjects } from '../editor/objectGraph'
import { createBoxShape, createLinear, type DrawStyle } from '../editor/shapeFactory'
import { getSceneBox, type SceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const ROW: FrameLayout = { direction: 'row', gap: 16, padding: 24, align: 'start' }

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const createCanvas = () => {
  const c = new fabric.Canvas(null, { width: 1200, height: 900 })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

const box = (left: number, top: number, width: number, height: number): SceneBox => ({
  left,
  top,
  width,
  height,
})

const addShape = (id: string, area: SceneBox): fabric.Object => {
  const rect = createBoxShape('rectangle', area, STYLE)
  rect.data = { ...rect.data, id }
  store().insertObjects([rect], { select: false })
  return rect
}

const addFrame = (id: string, area: SceneBox): fabric.Object => {
  const frame = createBoxShape('frame', area, STYLE)
  frame.data = { ...frame.data, id }
  store().addFrame(frame)
  return frame
}

const moveTo = (obj: fabric.Object, left: number, top: number): void => {
  obj.set({ left, top })
  obj.setCoords()
  store().settleFrames([obj])
}

// 所属しているフレームの要素ID（どこにも属していなければ null）
const frameOf = (id: string): string | null => {
  const { layers } = store()
  const parentId = layers.find((l) => l.objectId === id)?.parentId
  return layers.find((l) => l.id === parentId)?.objectId ?? null
}

const stack = (): (string | undefined)[] => canvas.getObjects().map((o) => o.data?.id)

const setLayout = (frame: fabric.Object, layout: Partial<FrameLayout> | null): void => {
  selectObjects(canvas, [frame])
  store().setFrameLayout(layout)
}

const expectBox = (obj: fabric.Object, expected: SceneBox): void => {
  const actual = getSceneBox(obj)
  expect(actual.left).toBeCloseTo(expected.left)
  expect(actual.top).toBeCloseTo(expected.top)
  expect(actual.width).toBeCloseTo(expected.width)
  expect(actual.height).toBeCloseTo(expected.height)
}

setupCanvasContext()
beforeEach(() => {
  canvas = createCanvas()
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    componentEdit: null,
    openGroupIds: [],
    selectedLayerIds: [],
  })
})
afterEach(() => useCanvasStore.setState({ fabricCanvas: null, openGroupIds: [] }))

describe('フレームの中に入るもの', () => {
  it('フレームの上に置いた要素は、その中身になる', () => {
    addFrame('frame', box(0, 0, 400, 300))
    addShape('a', box(20, 20, 100, 50))
    expect(frameOf('a')).toBe('frame')
  })

  it('一部が重なっていても、中心がフレームの外なら中身にならない', () => {
    addFrame('frame', box(0, 0, 400, 300))
    addShape('a', box(380, 20, 100, 50))
    expect(frameOf('a')).toBeNull()
  })

  it('フレームより大きな要素は、上に置いても中身にならない', () => {
    addFrame('frame', box(100, 100, 200, 150))
    addShape('background', box(0, 0, 400, 300))
    expect(frameOf('background')).toBeNull()
  })

  it('フレームが重なっている所では、手前のフレームの中身になる', () => {
    addFrame('back', box(0, 0, 400, 300))
    addFrame('front', box(200, 0, 400, 300))
    addShape('a', box(250, 20, 100, 50))
    expect(frameOf('a')).toBe('front')
  })

  it('隠したフレームの中には入らない', () => {
    addFrame('frame', box(0, 0, 400, 300)).visible = false
    addShape('a', box(20, 20, 100, 50))
    expect(frameOf('a')).toBeNull()
  })

  it('外から中へ動かすと所属し、外へ出すと外れる', () => {
    addFrame('frame', box(0, 0, 400, 300))
    const a = addShape('a', box(600, 20, 100, 50))
    moveTo(a, 20, 20)
    expect(frameOf('a')).toBe('frame')
    moveTo(a, 600, 20)
    expect(frameOf('a')).toBeNull()
  })

  it('フォルダに入れた要素は、フレームの上へ動かしても、フォルダに残る', () => {
    addFrame('frame', box(0, 0, 400, 300))
    const a = addShape('a', box(600, 20, 100, 50))
    store().groupLayersIntoFolder([store().layers.find((l) => l.objectId === 'a')!.id])
    const folder = store().selectedLayerIds[0]
    moveTo(a, 20, 20)
    expect(store().layers.find((l) => l.objectId === 'a')?.parentId).toBe(folder)
  })

  it('フレームの上に別のフレームを動かしても、入れ子にならない', () => {
    addFrame('large', box(0, 0, 600, 400))
    const small = addFrame('small', box(700, 0, 200, 100))
    moveTo(small, 50, 50)
    expect(frameOf('small')).toBeNull()
  })
})

describe('フレームを作る', () => {
  it('完全に囲んだ要素だけが、中身になる', () => {
    addShape('inside', box(20, 20, 100, 50))
    addShape('crossing', box(350, 20, 100, 50))
    addFrame('frame', box(0, 0, 400, 300))
    expect(frameOf('inside')).toBe('frame')
    expect(frameOf('crossing')).toBeNull()
  })

  it('ほかのフレームに入っている要素は、囲んでも移らない', () => {
    addFrame('first', box(0, 0, 200, 150))
    addShape('a', box(20, 20, 100, 50))
    addFrame('second', box(-50, -50, 400, 300))
    expect(frameOf('a')).toBe('first')
  })

  it('番号の付いた名前が付き、ボードの見出しとレイヤーの名前がそろう', () => {
    const first = addFrame('first', box(0, 0, 200, 150))
    const second = addFrame('second', box(300, 0, 200, 150))
    const nameOf = (id: string) => store().layers.find((l) => l.objectId === id)?.name
    expect([first, second].map((f) => f.data?.name)).toEqual(['フレーム 1', 'フレーム 2'])
    expect(['first', 'second'].map(nameOf)).toEqual(['フレーム 1', 'フレーム 2'])
  })

  it('レイヤーの名前を変えると、ボードの見出しも変わる', () => {
    const frame = addFrame('frame', box(0, 0, 200, 150))
    store().updateLayerName('frame', 'トップ画面')
    expect(frame.data?.name).toBe('トップ画面')
  })

  it('選んだものを囲むと、余白を空けた大きさのフレームができて、中身になる', () => {
    const a = addShape('a', box(100, 100, 100, 50))
    const b = addShape('b', box(300, 200, 100, 50))
    selectObjects(canvas, [a, b])
    store().frameSelection()
    const frame = canvas.getActiveObject()!
    const outer = getSceneBox(frame)
    expect(getFrameMembers(canvas, store().layers, frame)).toEqual([a, b])
    expect([outer.left, outer.top]).toEqual([76, 76])
    expectBox(a, box(100, 100, 100, 50))
    expectBox(b, box(300, 200, 100, 50))
  })

  it('グループの中を編集しているときに描いても、グループには入らず、グループごと囲む', () => {
    selectObjects(canvas, [
      addShape('a', box(100, 100, 50, 50)),
      addShape('b', box(200, 100, 50, 50)),
    ])
    store().groupSelection()
    const group = canvas.getActiveObject()!.data!.id!
    store().revealObject('a')
    // 描いている間は、ボードに載っている
    const frame = createBoxShape('frame', box(50, 50, 300, 200), STYLE)
    frame.data = { ...frame.data, id: 'frame' }
    canvas.add(frame)
    store().addFrame(frame)
    expect(store().openGroupIds).toEqual([])
    expect(stack()).toEqual(['frame', group])
    expect(frameOf(group)).toBe('frame')
  })

  it('フレームだけを選んでいるときは、囲んでも何も増えない', () => {
    selectObjects(canvas, [addFrame('frame', box(0, 0, 200, 150))])
    store().frameSelection()
    expect(stack()).toEqual(['frame'])
  })
})

describe('フレームの重なり順', () => {
  it('後から描いたフレームは、囲んだ要素を隠さないよう、その奥に入る', () => {
    addShape('a', box(20, 20, 100, 50))
    addShape('b', box(150, 20, 100, 50))
    addFrame('frame', box(0, 0, 400, 300))
    expect(stack()).toEqual(['frame', 'a', 'b'])
  })

  it('フレームより大きな背景があれば、その手前に入る', () => {
    addShape('background', box(-100, -100, 900, 700))
    addShape('a', box(20, 20, 100, 50))
    addFrame('frame', box(0, 0, 400, 300))
    expect(stack()).toEqual(['background', 'frame', 'a'])
  })

  it('ほかのフレームに重ねて描くと、そのフレームと中身の手前に入る', () => {
    addFrame('first', box(0, 0, 400, 300))
    addShape('a', box(20, 20, 100, 50))
    addFrame('second', box(200, 100, 400, 300))
    expect(stack()).toEqual(['first', 'a', 'second'])
  })

  it('フレームを最前面にすると、中身も一緒に手前へ来て、レイヤーの並びもそろう', () => {
    const frame = addFrame('frame', box(0, 0, 400, 300))
    addShape('a', box(20, 20, 100, 50))
    addShape('outside', box(600, 0, 100, 50))
    selectObjects(canvas, [frame])
    store().restackSelection('front')
    expect(stack()).toEqual(['outside', 'frame', 'a'])
    expect(store().layers.map((l) => l.objectId)).toEqual(['frame', 'a', 'outside'])
  })

  it('フレームより奥にあった要素を中へ動かすと、隠れずに、中身のいちばん手前へ出る', () => {
    addFrame('frame', box(0, 0, 400, 300))
    addShape('a', box(20, 20, 100, 50))
    addShape('outside', box(600, 200, 100, 50))
    const behind = addShape('behind', box(600, 0, 100, 50))
    selectObjects(canvas, [behind])
    store().restackSelection('back')
    expect(stack()).toEqual(['behind', 'frame', 'a', 'outside'])
    moveTo(behind, 150, 20)
    expect(stack()).toEqual(['frame', 'a', 'behind', 'outside'])
  })
})

describe('フレームと一緒に動くもの', () => {
  it('矢印キーでフレームを動かすと、中身だけが一緒に動く', () => {
    const frame = addFrame('frame', box(0, 0, 400, 300))
    const a = addShape('a', box(20, 20, 100, 50))
    const outside = addShape('outside', box(600, 0, 100, 50))
    selectObjects(canvas, [frame])
    store().moveSelectedObject('down', false)
    expectBox(frame, box(0, 1, 400, 300))
    expectBox(a, box(20, 21, 100, 50))
    expectBox(outside, box(600, 0, 100, 50))
  })

  it('フレームと中身を両方選んで動かしても、中身は2回動かない', () => {
    const frame = addFrame('frame', box(0, 0, 400, 300))
    const a = addShape('a', box(20, 20, 100, 50))
    selectObjects(canvas, [frame, a])
    store().moveSelectedObject('right', false)
    canvas.discardActiveObject()
    expectBox(a, box(21, 20, 100, 50))
  })

  it('フレームを消すと、中身も消える', () => {
    addFrame('frame', box(0, 0, 400, 300))
    addShape('a', box(20, 20, 100, 50))
    addShape('outside', box(600, 0, 100, 50))
    store().removeLayers(['frame'])
    expect(stack()).toEqual(['outside'])
  })

  it('フレームを複製すると、中身も複製され、新しいフレームの中に入る', async () => {
    const frame = addFrame('frame', box(0, 0, 400, 300))
    addShape('a', box(20, 20, 100, 50))
    selectObjects(canvas, [frame])
    await store().duplicateSelection()
    const copy = canvas.getActiveObject()!
    const members = getFrameMembers(canvas, store().layers, copy)
    expect(copy).not.toBe(frame)
    expect(members).toHaveLength(1)
    expect(members[0].data?.id).not.toBe('a')
  })
})

describe('フレームの自動配置', () => {
  it('横に並べると、左から順に同じ間隔で並び、枠は中身と余白の大きさになる', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    const right = addShape('right', box(300, 200, 80, 60))
    const left = addShape('left', box(50, 100, 100, 40))
    setLayout(frame, ROW)
    expectBox(left, box(24, 24, 100, 40))
    expectBox(right, box(24 + 100 + 16, 24, 80, 60))
    expectBox(frame, box(0, 0, 24 + 100 + 16 + 80 + 24, 24 + 60 + 24))
  })

  it('縦に並べると、上から順に並ぶ', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    const low = addShape('low', box(50, 200, 80, 60))
    const high = addShape('high', box(300, 30, 100, 40))
    setLayout(frame, { direction: 'column', gap: 10, padding: 20 })
    expectBox(high, box(20, 20, 100, 40))
    expectBox(low, box(20, 20 + 40 + 10, 80, 60))
    expectBox(frame, box(0, 0, 20 + 100 + 20, 20 + 40 + 10 + 60 + 20))
  })

  it.each([
    ['start', 24],
    ['center', 34],
    ['end', 44],
  ] as const)('そろえ方を %s にすると、低い要素の上端が %d になる', (align, top) => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    const low = addShape('low', box(50, 100, 100, 40))
    addShape('tall', box(300, 100, 80, 60))
    setLayout(frame, { ...ROW, align })
    expect(getSceneBox(low).top).toBeCloseTo(top)
  })

  it('並んでいる要素を、別の要素の右まで動かすと、順番が入れ替わる', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    const a = addShape('a', box(20, 100, 100, 40))
    const b = addShape('b', box(200, 100, 100, 40))
    setLayout(frame, ROW)
    moveTo(a, 180, 24)
    expect(getSceneBox(b).left).toBeCloseTo(24)
    expect(getSceneBox(a).left).toBeCloseTo(24 + 100 + 16)
  })

  it('隠した要素の分は詰めて並び、また出すと元の並びに戻る', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    addShape('a', box(20, 100, 100, 40))
    const b = addShape('b', box(200, 100, 100, 40))
    setLayout(frame, ROW)
    const hidden = store().layers.find((l) => l.objectId === 'a')!
    store().toggleLayerVisibility(hidden.id)
    expect(getSceneBox(b).left).toBeCloseTo(24)
    store().toggleLayerVisibility(hidden.id)
    expect(getSceneBox(b).left).toBeCloseTo(24 + 100 + 16)
  })

  it('離れた2つをまとめると重ならずに並び、ほどくとそれぞれが並ぶ', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    const [a, b, c] = ['a', 'b', 'c'].map((id, i) => addShape(id, box(20 + i * 150, 100, 100, 40)))
    setLayout(frame, ROW)
    selectObjects(canvas, [a, c])
    store().groupSelection()
    const items = [canvas.getActiveObject()!, b].map(getSceneBox)
    const [first, second] = items.sort((x, y) => x.left - y.left)
    expect(second.left).toBeCloseTo(first.left + first.width + 16)
    store().ungroupSelection()
    const lefts = [a, b, c].map((o) => getSceneBox(o).left).sort((x, y) => x - y)
    ;[24, 140, 256].forEach((left, i) => expect(lefts[i]).toBeCloseTo(left))
  })

  it('グループを開いている間は、中身をまとめて1つとして並べる', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    const upper = addShape('upper', box(20, 100, 100, 40))
    const lower = addShape('lower', box(40, 160, 100, 40))
    const next = addShape('next', box(300, 100, 80, 60))
    selectObjects(canvas, [upper, lower])
    store().groupSelection()
    const group = canvas.getActiveObject()!
    setLayout(frame, ROW)
    store().enterGroup(group)
    // 中身を広げると、中の配置は変えずに、隣の要素が場所を空ける
    moveTo(lower, getSceneBox(lower).left + 30, getSceneBox(lower).top)
    expectBox(upper, box(24, 24, 100, 40))
    expectBox(lower, box(24 + 50, 24 + 60, 100, 40))
    expectBox(next, box(24 + 150 + 16, 24, 80, 60))
    store().exitAllGroups()
    expectBox(next, box(24 + 150 + 16, 24, 80, 60))
  })

  it('部品を編集している間は、その部品の外にあるフレームを並べ直さない', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    const a = addShape('a', box(20, 100, 100, 40))
    setLayout(frame, ROW)
    const instance = { id: 'i', left: 0, top: 0, angle: 0, opacity: 1, flipX: false, flipY: false }
    const baselineIds = ['frame', 'a']
    const session = { componentId: 'c', pageId: 'p', baselineIds, instance, layerName: '' }
    useCanvasStore.setState({ componentEdit: session })
    moveTo(a, 60, 60)
    expectBox(a, box(60, 60, 100, 40))
    // 編集中に描いた要素も、外のフレームには入らない
    addShape('b', box(100, 40, 20, 20))
    expect(frameOf('b')).toBeNull()
    useCanvasStore.setState({ componentEdit: null })
    store().settleFrames()
    expectBox(a, box(24, 24, 100, 40))
  })

  it('図形につながった線は、並びに入らない', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    addShape('a', box(20, 100, 100, 40))
    addShape('b', box(300, 100, 100, 40))
    const line = createLinear('line', { x: 120, y: 120 }, { x: 300, y: 120 }, STYLE)
    line.data = { ...line.data, id: 'line', connect: { start: { id: 'a' }, end: { id: 'b' } } }
    store().insertObjects([line], { select: false })
    setLayout(frame, ROW)
    expect(frameOf('line')).toBe('frame')
    expectBox(frame, box(0, 0, 24 + 100 + 16 + 100 + 24, 24 + 40 + 24))
  })

  it('中身を1つ消すと、枠も縮む', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    addShape('a', box(20, 100, 100, 40))
    addShape('b', box(200, 100, 100, 40))
    setLayout(frame, ROW)
    store().removeLayers(['a'])
    expectBox(frame, box(0, 0, 24 + 100 + 24, 24 + 40 + 24))
  })

  it('自動配置をやめても、並んだ位置と枠の大きさはそのまま残る', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    const a = addShape('a', box(20, 100, 100, 40))
    setLayout(frame, ROW)
    setLayout(frame, null)
    expect(frame.data?.layout).toBeUndefined()
    expectBox(a, box(24, 24, 100, 40))
    expectBox(frame, box(0, 0, 148, 88))
  })

  it('選んだものを囲んで並べるまでが、1回分の取り消しになる', () => {
    const shapes = [addShape('a', box(0, 0, 100, 40)), addShape('b', box(200, 90, 80, 60))]
    store().clearHistory()
    store().saveHistory()
    selectObjects(canvas, shapes)
    runCommand('autoLayout')
    expect(canvas.getActiveObject()?.data?.layout).toEqual(DEFAULT_LAYOUT)
    expect(getSceneBox(shapes[1]).top).toBeCloseTo(getSceneBox(shapes[0]).top)
    const { history } = store()
    expect(history).toHaveLength(2)
    // 囲んだだけの途中の形ではなく、並べた後の形を記録している
    expect(readBoard(history[1].board)).toEqual(serializeCanvas(canvas))
  })

  it('フレームを選んでいないときは、自動配置の設定は変わらない', () => {
    const frame = addFrame('frame', box(0, 0, 600, 400))
    selectObjects(canvas, [addShape('a', box(20, 100, 100, 40))])
    store().setFrameLayout(ROW)
    expect(frame.data?.layout).toBeUndefined()
  })
})
