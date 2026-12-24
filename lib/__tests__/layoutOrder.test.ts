import { describe, expect, it, vi } from 'vitest'
import type { fabric } from 'fabric'
import { setupComponentBoard, childrenOf } from '@/tests/componentBoard'
import { internalsOf, type ActiveTransform } from '../canvas/internals'
import { runCommand } from '../commands/commands'
import { createLinear, type DrawStyle } from '../editor/shapeFactory'
import { captureNodes } from '../components/captureNodes'
import { layoutPlaced } from '../components/instanceLayout'
import { selectObjects } from '../editor/objectGraph'
import { findDropLine, stepItems } from '../frames/boardLayout'
import { guessDirection, sortItems } from '../frames/frameLayout'
import type { FrameLayout } from '../frames/frameTypes'
import { getSceneBox } from '../geometry/absolute'
import { resizeObjectTo } from '../geometry/resize'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const STYLE: DrawStyle = {
  defaults: { fill: '', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const ROW: FrameLayout = { direction: 'row', gap: 16, padding: 24, align: 'center' }
const COLUMN: FrameLayout = { ...ROW, direction: 'column' }

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

// 横（縦）に並べたフレームに、同じ大きさの四角を入れる
const setupFrame = (ids: string[], layout = ROW): fabric.Object => {
  ids.forEach((id, i) =>
    board.shape(id, {
      left: layout.direction === 'row' ? 40 + i * 120 : 40,
      top: layout.direction === 'row' ? 40 : 40 + i * 120,
      width: 80,
      height: 60,
    })
  )
  const frame = board.frame('frame', { left: 0, top: 0, width: 900, height: 700 })
  board.select('frame')
  store().setFrameLayout(layout)
  board.canvas.discardActiveObject()
  return frame
}

// ボードでの並び（左から、または上から）
const placed = (axis: 'left' | 'top' = 'left'): string[] => {
  const frameId = store().layers.find((l) => l.objectId === 'frame')?.id
  return store()
    .layers.filter((l) => l.parentId === frameId && l.visible)
    .map((l) => l.objectId)
    .sort((a, b) => getSceneBox(board.find(a))[axis] - getSceneBox(board.find(b))[axis])
}

const drag = (id: string, left: number, top: number): void => {
  const obj = board.find(id)
  obj.set({ left, top })
  obj.setCoords()
  store().settleFrames([obj])
}

describe('並べる順', () => {
  const item = (id: string, left: number, width = 10, isHidden = false) => ({
    id,
    box: { left, top: 0, width, height: 10 },
    isHidden,
  })
  const idsOf = (items: { id: string }[]) => items.map(({ id }) => id).join('')

  it('覚えている順を保ち、無いものは位置で間に入れる', () => {
    const items = [item('a', 0, 100), item('b', 20), item('x', 60), item('c', 200)]
    expect(idsOf(sortItems(ROW, items, ['a', 'b', 'c']))).toBe('abxc')
    expect(idsOf(sortItems(ROW, items))).toBe('baxc')
  })

  it('消えたものは飛ばし、隠したものの位置には左右されない', () => {
    const items = [item('a', 0), item('h', 999, 10, true), item('c', 40), item('x', 20)]
    expect(idsOf(sortItems(ROW, items, ['a', 'gone', 'h', 'c']))).toBe('ahxc')
  })

  it('選んだものは、間隔を保ったまま1つずれ、端では動かない', () => {
    const items = ['a', 'b', 'c', 'd'].map((id, i) => item(id, i * 20))
    const step = (ids: string, by: 1 | -1) => stepItems(items, new Set(ids), by)?.join('')
    expect(step('b', 1)).toBe('acbd')
    expect(step('b', -1)).toBe('bacd')
    expect(step('bc', 1)).toBe('adbc')
    expect(step('ac', 1)).toBe('badc')
    expect(step('d', 1)).toBeUndefined()
    expect(step('ab', -1)).toBeUndefined()
  })

  it('隠したものは数えず、同じ番目に残す', () => {
    const items = [item('a', 0), item('h', 0, 10, true), item('b', 20)]
    expect(stepItems(items, new Set('a'), 1)).toEqual(['b', 'h', 'a'])
  })
})

describe('自動で並べるフレームの順は、並べ替えるまで変わらない', () => {
  it.each([
    ['横', ROW, 'left', 'width'],
    ['縦', COLUMN, 'top', 'height'],
  ] as const)('%sに並べた1つ目を、隣を越える大きさにしても同じ', (_name, layout, axis, side) => {
    setupFrame(['a', 'b', 'c'], layout)
    const first = board.find('a')
    first.set({ [side]: 500 })
    first.setCoords()
    store().settleFrames()
    expect(placed(axis)).toEqual(['a', 'b', 'c'])
    expect(getSceneBox(first)[axis]).toBeCloseTo(24)
  })

  it('左の端から広げて、前の要素を越えても同じ', () => {
    setupFrame(['a', 'b', 'c'])
    const last = board.find('c')
    last.set({ left: -400, width: 700 })
    last.setCoords()
    store().settleFrames()
    expect(placed()).toEqual(['a', 'b', 'c'])
  })

  it('覚えた順の無い前のデータは、いまの位置で決めてから覚える', () => {
    const frame = setupFrame(['a', 'b'])
    const { layoutOrder: _order, ...data } = frame.data!
    frame.data = data
    store().settleFrames()
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
  })

  it('ドラッグした要素だけが、離した所に入り直す', () => {
    setupFrame(['a', 'b', 'c'])
    board.find('b').set({ width: 400 })
    store().settleFrames()
    // 4つ目は、大きくした b の左半分で離すと、b の手前に入る
    drag('c', 130, 30)
    expect(placed()).toEqual(['a', 'c', 'b'])
  })

  it('外へ出すと並びから外れ、戻すとその位置に入る', () => {
    const frame = setupFrame(['a', 'b', 'c'])
    drag('a', 1500, 1500)
    expect(placed()).toEqual(['b', 'c'])
    expect(frame.data?.layoutOrder).toEqual(['b', 'c'])
    drag('a', 110, 30)
    expect(placed()).toEqual(['b', 'a', 'c'])
  })

  it('隠している間に並べ替えても、出すと元の所に戻る', () => {
    setupFrame(['a', 'b', 'c'])
    const id = store().layers.find((l) => l.objectId === 'b')!.id
    store().toggleLayerVisibility(id)
    board.select('a')
    runCommand('nudge:right')
    expect(placed()).toEqual(['c', 'a'])
    store().toggleLayerVisibility(id)
    expect(placed()).toEqual(['c', 'b', 'a'])
  })

  it('複製は、小さな要素が続いていても、元のすぐ後ろに並ぶ', async () => {
    setupFrame(['a', 'b', 'c'])
    ;['a', 'b', 'c'].forEach((id) => board.find(id).set({ width: 6 }))
    store().settleFrames()
    board.select('a')
    await store().duplicateSelection()
    const copy = board.active().data!.id!
    expect(placed()).toEqual(['a', copy, 'b', 'c'])
  })

  it('Alt を押したドラッグでは、離すまで並べ直さず、離した所に入る', async () => {
    setupFrame(['a', 'b', 'c'])
    board.select('a')
    const dragged = board.find('a')
    const before = getSceneBox(board.find('b')).left
    internalsOf(board.canvas)._currentTransform = {} as ActiveTransform
    dragged.set({ left: (dragged.left ?? 0) + 10 }).setCoords()
    const held = getSceneBox(dragged).left
    await store().leaveCopies({ x: 10, y: 0 })
    expect(getSceneBox(dragged).left).toBeCloseTo(held)
    expect(getSceneBox(board.find('b')).left).toBeCloseTo(before)
    internalsOf(board.canvas)._currentTransform = null
    store().settleFrames([dragged])
    expect(placed()).toEqual(['a', dragged.data!.id, 'b', 'c'])
  })

  it('写しができる前に離していても、並べ直す', async () => {
    setupFrame(['a', 'b'])
    const before = getSceneBox(board.find('b')).left
    board.select('a')
    await store().leaveCopies({ x: 0, y: 0 })
    expect(getSceneBox(board.find('b')).left).toBeGreaterThan(before)
  })

  it('フレームごと複製しても、複製した中で順が変わらない', async () => {
    setupFrame(['a', 'b'])
    board.find('a').set({ width: 400 })
    store().settleFrames()
    board.select('frame')
    await store().duplicateSelection()
    const copy = board.active()
    const order = copy.data!.layoutOrder!
    expect(order).toHaveLength(2)
    expect(order).not.toContain('a')
    const [first, second] = order.map((id) => getSceneBox(board.find(id)))
    expect(first.width).toBeGreaterThan(second.width)
    expect(first.left).toBeLessThan(second.left)
  })

  it('グループを開いて中を大きくしても、グループの場所は変わらない', () => {
    setupFrame(['a', 'b', 'c'])
    board.select('a', 'b')
    store().groupSelection()
    const group = board.active()
    const id = group.data!.id!
    expect(placed()).toEqual([id, 'c'])
    store().enterGroup(group)
    board.find('b').set({ width: 700 })
    store().settleFrames()
    expect(getSceneBox(board.find('c')).left).toBeGreaterThan(getSceneBox(board.find('b')).left)
    store().exitAllGroups()
    expect(placed()).toEqual([id, 'c'])
    board.select(id)
    store().ungroupSelection()
    expect(placed()).toEqual(['a', 'b', 'c'])
  })

  it('取り消してやり直しても、並べ替えた順が残る', async () => {
    setupFrame(['a', 'b', 'c'])
    // 変更があれば記録を予約するのは、ボードの側の役目
    board.canvas.on('object:modified', () => store().scheduleHistory())
    store().saveHistory()
    board.select('a')
    runCommand('nudge:right')
    store().flushHistory()
    expect(placed()).toEqual(['b', 'a', 'c'])
    await board.undo()
    expect(placed()).toEqual(['a', 'b', 'c'])
    await board.redo()
    board.find('b').set({ width: 500 })
    store().settleFrames()
    expect(placed()).toEqual(['b', 'a', 'c'])
  })

  it('自動で並べるのをやめて置き直したら、次は、その位置の順に並べる', () => {
    setupFrame(['a', 'b'])
    board.select('frame')
    store().setFrameLayout(null)
    board.find('a').set({ left: 600 })
    store().setFrameLayout({})
    expect(placed()).toEqual(['b', 'a'])
  })
})

describe('並べるフレームの中での矢印キー', () => {
  it('並べる向きの矢印で1つずつ入れ替わり、直交する向きでは何も起きない', () => {
    setupFrame(['a', 'b', 'c'])
    board.select('c')
    runCommand('nudge:left')
    expect(placed()).toEqual(['a', 'c', 'b'])
    runCommand('nudge:left:big')
    expect(placed()).toEqual(['c', 'a', 'b'])
    const before = getSceneBox(board.find('c'))
    runCommand('nudge:left')
    runCommand('nudge:up')
    expect(getSceneBox(board.find('c'))).toEqual(before)
  })

  it('縦に並べているときは、上下の矢印で入れ替わる', () => {
    setupFrame(['a', 'b'], COLUMN)
    board.select('a')
    runCommand('nudge:right')
    expect(placed('top')).toEqual(['a', 'b'])
    runCommand('nudge:down')
    expect(placed('top')).toEqual(['b', 'a'])
  })

  it('いくつか選んでいれば、まとめて1つ動き、選択の枠も合う', () => {
    setupFrame(['a', 'b', 'c'])
    board.select('a', 'b')
    runCommand('nudge:right')
    expect(placed()).toEqual(['c', 'a', 'b'])
    expect(getSceneBox(board.active()).left).toBeCloseTo(getSceneBox(board.find('a')).left)
  })

  it('要素をつなぐ線も一緒に選んでいても、入れ替わり、つながりは残る', () => {
    setupFrame(['a', 'b', 'c'])
    const arrow = board.arrow('arrow', [60, 60], [180, 60])
    arrow.data = { ...arrow.data, connect: { start: { id: 'a' }, end: { id: 'b' } } }
    board.select('a', 'b', 'arrow')
    runCommand('nudge:right')
    expect(placed().filter((id) => id !== 'arrow')).toEqual(['c', 'a', 'b'])
    expect(arrow.data?.connect?.start?.id).toBe('a')
  })

  it('続けて押しても、1回ずつ取り消せる', async () => {
    setupFrame(['a', 'b', 'c'])
    // 変更があれば記録を予約するのは、ボードの側の役目
    board.canvas.on('object:modified', () => store().scheduleHistory())
    store().saveHistory()
    board.select('a')
    runCommand('nudge:right')
    runCommand('nudge:right')
    store().flushHistory()
    await board.undo()
    expect(placed()).toEqual(['b', 'a', 'c'])
    await board.undo()
    expect(placed()).toEqual(['a', 'b', 'c'])
  })

  it('並べていないフレームの中や、外の要素も選んでいるときは、ふつうに動く', () => {
    setupFrame(['a', 'b'])
    const outside = board.shape('outside', { left: 1000, top: 0, width: 50, height: 50 })
    board.select('a', 'outside')
    runCommand('nudge:down')
    board.canvas.discardActiveObject()
    expect(getSceneBox(outside).top).toBeCloseTo(1)
  })
})

describe('いくつか一緒に動かしたとき', () => {
  // lead をつかんで、全部を dx だけ動かして離す
  const dragAll = (ids: string[], lead: string, dx: number, dy = 0) => {
    const objects = ids.map(board.find)
    objects.forEach((o) => {
      o.set({ left: o.left! + dx, top: o.top! + dy })
      o.setCoords()
    })
    store().settleFrames(objects, board.find(lead))
  }

  it('つかんだものが入る所に、元の順のまま続けて入る', () => {
    setupFrame(['a', 'b', 'c', 'd'])
    dragAll(['b', 'c'], 'c', 140)
    expect(placed()).toEqual(['a', 'd', 'b', 'c'])
    dragAll(['b', 'c'], 'b', -200)
    expect(placed()).toEqual(['b', 'c', 'a', 'd'])
  })

  it('外にある2つを、まとめて入れたり、出したりできる', () => {
    setupFrame(['a', 'b'])
    board.shape('x', { left: 40, top: 400, width: 40, height: 40 })
    board.shape('y', { left: 400, top: 400, width: 40, height: 40 })
    dragAll(['x', 'y'], 'x', 0, -360)
    expect(placed()).toEqual(expect.arrayContaining(['a', 'b', 'x', 'y']))
    dragAll(['x', 'y'], 'x', 0, 600)
    expect(placed()).toEqual(['a', 'b'])
  })
})

describe('向きの決め方', () => {
  const box = (left: number, top: number, width: number, height = 20) => ({
    left,
    top,
    width,
    height,
  })

  it('縦に並んだ長さの違う文は縦、横に並んだものは横にする', () => {
    expect(guessDirection([box(0, 0, 400), box(0, 30, 60), box(0, 60, 200)])).toBe('column')
    expect(guessDirection([box(0, 0, 40, 300), box(60, 0, 40, 20)])).toBe('row')
    expect(guessDirection([box(0, 0, 10), box(20, 100, 10), box(40, 200, 10)])).toBe('column')
    expect(guessDirection([])).toBe('row')
  })

  it('左をそろえて縦に置いたものは、上からの順のまま縦に並ぶ', () => {
    board.shape('long', { left: 0, top: 0, width: 300, height: 40 })
    board.shape('short', { left: 0, top: 60, width: 60, height: 40 })
    board.shape('middle', { left: 0, top: 120, width: 150, height: 40 })
    board.select('long', 'short', 'middle')
    runCommand('autoLayout')
    expect(board.active().data).toMatchObject({
      layout: { direction: 'column' },
      layoutOrder: ['long', 'short', 'middle'],
    })
  })
})

describe('並べた要素の上に描いた線', () => {
  const draw = ([x1, y1]: [number, number], [x2, y2]: [number, number]) => {
    const line = createLinear('arrow', { x: x1, y: y1 }, { x: x2, y: y2 }, STYLE)
    store().insertObjects([line])
    return line
  }

  it('並びに入らず描いた所に残り、要素がずれると一緒に動く', () => {
    const frame = setupFrame(['a', 'b'])
    const { width } = getSceneBox(frame)
    const before = getSceneBox(board.find('b'))
    const y = before.top + 30
    const mark = draw([before.left + 10, y], [before.left + 60, y])
    expect(getSceneBox(frame).width).toBeCloseTo(width)
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
    const { left } = getSceneBox(mark)
    board.find('a').set({ width: 180 })
    store().settleFrames()
    expect(getSceneBox(board.find('b')).left - before.left).toBeCloseTo(100)
    expect(getSceneBox(mark).left - left).toBeCloseTo(100)
  })

  const leftOf = (obj: fabric.Object) => getSceneBox(obj).left
  const drawOn = (id: string) => {
    const { left, top } = getSceneBox(board.find(id))
    return draw([left + 10, top + 30], [left + 60, top + 30])
  }
  // 載っている要素との左端の差
  const offsetOf = (mark: fabric.Object, id: string) => leftOf(mark) - leftOf(board.find(id))

  it('要素の間に引いた区切りの線は並べ、2つにまたがる書き込みは並べない', () => {
    const frame = setupFrame(['a', 'b'])
    const { left, top } = getSceneBox(board.find('b'))
    const divider = draw([left - 8, top], [left - 8, top + 40])
    expect(frame.data?.layoutOrder).toEqual(['a', divider.data?.id, 'b'])
    const across = draw([30, top + 30], [getSceneBox(board.find('b')).left + 40, top + 30])
    expect(frame.data?.layoutOrder).not.toContain(across.data?.id)
  })

  it('となりの要素が大きくなって重なっても、別の要素の上へ移らない', () => {
    setupFrame(['a', 'b'])
    const mark = drawOn('b')
    const before = offsetOf(mark, 'b')
    board.find('a').set({ width: 900 })
    store().settleFrames()
    expect(offsetOf(mark, 'b')).toBeCloseTo(before)
  })

  it('並べ替えても、載っている要素に付いて動く', () => {
    const frame = setupFrame(['a', 'b'])
    const mark = drawOn('b')
    const before = offsetOf(mark, 'b')
    const a = board.find('a')
    a.set({ left: 130 })
    a.setCoords()
    store().settleFrames([a], a)
    expect(frame.data?.layoutOrder).toEqual(['b', 'a'])
    expect(offsetOf(mark, 'b')).toBeCloseTo(before)
  })

  it('載っている要素を隠して、また出しても、離れない', () => {
    setupFrame(['a', 'b'])
    const mark = drawOn('b')
    const before = offsetOf(mark, 'b')
    board.find('b').visible = false
    board.find('a').set({ width: 200 })
    store().settleFrames()
    board.find('b').visible = true
    store().settleFrames()
    expect(offsetOf(mark, 'b')).toBeCloseTo(before)
  })

  it('要素と一緒に複製すると、それぞれの要素に載る', async () => {
    const frame = setupFrame(['a', 'b'])
    const mark = drawOn('a')
    const before = offsetOf(mark, 'a')
    selectObjects(board.canvas, [board.find('a'), mark])
    await store().duplicateSelection()
    expect(frame.data?.layoutOrder).toHaveLength(3)
    const copy = board.canvas.getObjects().find((o) => o.data?.type === 'arrow' && o !== mark)!
    expect(copy.data?.markOf).toBe(frame.data?.layoutOrder?.[1])
    expect(offsetOf(copy, copy.data!.markOf!)).toBeCloseTo(before)
    expect(offsetOf(mark, 'a')).toBeCloseTo(before)
  })

  it('要素と一緒に貼っても、離れない', async () => {
    const frame = setupFrame(['a', 'b'])
    const mark = drawOn('a')
    const before = offsetOf(mark, 'a')
    selectObjects(board.canvas, [board.find('a'), mark])
    store().copySelection()
    await store().pasteClipboard({ inPlace: true })
    const copy = board.canvas.getObjects().find((o) => o.data?.type === 'arrow' && o !== mark)!
    expect(frame.data?.layoutOrder).toContain(copy.data?.markOf)
    expect(offsetOf(copy, copy.data!.markOf!)).toBeCloseTo(before)
    expect(offsetOf(mark, 'a')).toBeCloseTo(before)
  })

  it('並べ始める前に描いてあった下線も、載っている要素と一緒に並ぶ', () => {
    board.shape('a', { left: 0, top: 0, width: 80, height: 60 })
    board.shape('b', { left: 300, top: 0, width: 80, height: 60 })
    const mark = drawOn('b')
    const before = offsetOf(mark, 'b')
    selectObjects(board.canvas, board.canvas.getObjects())
    store().frameSelection(ROW)
    const frame = board.canvas.getObjects().find((o) => o.data?.type === 'frame')!
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
    expect(offsetOf(mark, 'b')).toBeCloseTo(before)
  })

  it('載っていた要素だけを消すと、ふつうの線として並ぶ', () => {
    const frame = setupFrame(['a', 'b'])
    const mark = drawOn('a')
    selectObjects(board.canvas, [board.find('a')])
    store().deleteSelection()
    store().settleFrames()
    expect(frame.data?.layoutOrder).toEqual([mark.data?.id, 'b'])
    expect(mark.data?.markOf).toBeUndefined()
  })

  it('書き込みだけをグループにしても、要素の間に入らない', () => {
    const frame = setupFrame(['a', 'b'])
    const marks = [drawOn('a'), drawOn('a')]
    selectObjects(board.canvas, marks)
    store().groupSelection()
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
    store().ungroupSelection()
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
    expect(marks.map((o) => o.data?.markOf)).toEqual(['a', 'a'])
  })

  it('載っている要素を1つグループに入れても、そのグループに付いて動く', () => {
    const frame = setupFrame(['a', 'b', 'c'])
    const mark = drawOn('b')
    selectObjects(board.canvas, [board.find('b'), board.find('c')])
    store().groupSelection()
    expect(frame.data?.layoutOrder).toHaveLength(2)
    const group = board.canvas.getObjects().find((o) => o.type === 'group')!
    const before = leftOf(mark) - leftOf(group)
    board.find('a').set({ width: 300 })
    store().settleFrames()
    expect(leftOf(mark) - leftOf(group)).toBeCloseTo(before)
  })

  it('部品にして、置いた先で並べ直しても、載っている要素から離れない', async () => {
    setupFrame(['a', 'b'])
    const mark = drawOn('b')
    const before = offsetOf(mark, 'b')
    await board.create('frame')
    const [instance] = board.instances()
    const find = (isTarget: (o: fabric.Object) => boolean) => childrenOf(instance).find(isTarget)!
    const line = find((o) => !!o.data?.markOf)
    const carrier = find((o) => o.data?.nodeId === line.data?.markOf)
    const other = find((o) => !o.data?.frame && o !== line && o !== carrier)
    other.set({ width: 900 })
    layoutPlaced(instance)
    expect(leftOf(line) - leftOf(carrier)).toBeCloseTo(before)
  })

  const settle = (lead: fabric.Object, ...others: fabric.Object[]) =>
    store().settleFrames([lead, ...others], lead)
  const moveBy = (obj: fabric.Object, dx: number, dy = 0) => {
    obj.set({ left: (obj.left ?? 0) + dx, top: (obj.top ?? 0) + dy })
    obj.setCoords()
  }

  it('フレームと外の要素を一緒に動かしても、中身はフレームに入ったまま', () => {
    const frame = setupFrame(['a', 'b'])
    drawOn('b')
    const box = board.shape('outside', { left: 40, top: 800, width: 80, height: 60 })
    const parents = () => store().layers.map((l) => [l.objectId, l.parentId])
    const before = parents()
    for (const obj of board.canvas.getObjects()) moveBy(obj, 0, 50)
    settle(box, frame)
    expect(parents()).toEqual(before)
    settle(frame, box)
    expect(parents()).toEqual(before)
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
  })

  it('書き込みだけのグループは、開いて中を動かしても、要素の間に入らない', () => {
    const frame = setupFrame(['a', 'b'])
    const marks = [drawOn('b'), drawOn('b')]
    selectObjects(board.canvas, marks)
    store().groupSelection()
    const group = board.canvas.getObjects().find((o) => o.type === 'group')!
    const before = offsetOf(group, 'b')
    store().enterGroup(group)
    expect(store().openGroupIds).toHaveLength(1)
    store().settleFrames()
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
    store().exitAllGroups()
    const closed = board.canvas.getObjects().find((o) => o.type === 'group')!
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
    expect(offsetOf(closed, 'b')).toBeCloseTo(before)
  })

  it('書き込みだけの部品は、中身の編集を終えても、やめても、載っている要素から離れない', async () => {
    const frame = setupFrame(['a', 'b'])
    selectObjects(board.canvas, [drawOn('b'), drawOn('b')])
    await store().createComponentFromSelection()
    const before = offsetOf(board.instances()[0], 'b')
    for (const close of [store().finishComponentEdit, store().cancelComponentEdit]) {
      board.canvas.setActiveObject(board.instances()[0])
      await store().startComponentEdit()
      await close()
      expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
      expect(offsetOf(board.instances()[0], 'b')).toBeCloseTo(before)
    }
  })

  it('要素の上から、要素の間へ動かした線は、並びに入る。少しでも重なっていれば、載せたままにする', () => {
    const frame = setupFrame(['a', 'b'])
    const { left, top } = getSceneBox(board.find('b'))
    const line = draw([left + 10, top + 5], [left + 10, top + 45])
    expect(line.data?.markOf).toBe('b')
    moveBy(line, -9)
    settle(line)
    expect(line.data?.markOf).toBe('b')
    moveBy(line, -9)
    const frameLine = findDropLine(board.canvas, store().layers, frame, [line], line)
    expect(frameLine?.[0].x).toBeCloseTo(left - 8)
    settle(line)
    expect(frame.data?.layoutOrder).toEqual(['a', line.data?.id, 'b'])
  })

  it('並べる向きと違う向きへ外した下線は、並びに割り込まず、載せたままにする', () => {
    const frame = setupFrame(['a', 'b'])
    const { left, top, height } = getSceneBox(board.find('b'))
    const line = draw([left + 10, top + height - 4], [left + 50, top + height - 4])
    expect(line.data?.markOf).toBe('b')
    line.set({ top: line.top! + 10 }).setCoords()
    expect(findDropLine(board.canvas, store().layers, frame, [line], line)).toBeNull()
    settle(line)
    expect(line.data?.markOf).toBe('b')
    expect(frame.data?.layoutOrder).toEqual(['a', 'b'])
  })

  it('レイヤーの一覧で要素をフレームから出すと、上の書き込みも付いて行く', () => {
    const frame = setupFrame(['a', 'b'])
    const mark = drawOn('b')
    const before = offsetOf(mark, 'b')
    const layerOf = (id?: string) => store().layers.find((l) => l.objectId === id)!
    store().moveLayers([layerOf('b').id], null, 0)
    expect(layerOf(mark.data?.id).parentId).toBeUndefined()
    expect(frame.data?.layoutOrder).toEqual(['a'])
    expect(offsetOf(mark, 'b')).toBeCloseTo(before)
    const objects = board.canvas.getObjects()
    expect(objects.indexOf(mark)).toBeGreaterThan(objects.indexOf(board.find('b')))

    // 戻すときも一緒に戻る
    store().moveLayers([layerOf('b').id], layerOf('frame').id, 0)
    expect(layerOf(mark.data?.id).parentId).toBe(layerOf('frame').id)
    expect(frame.data?.layoutOrder).toHaveLength(2)
    expect(offsetOf(mark, 'b')).toBeCloseTo(before)
  })

  it('フレームの外の要素に重ねてフォルダにまとめるときも、上の書き込みが付いて行く', () => {
    const frame = setupFrame(['a', 'b'])
    const mark = drawOn('b')
    board.shape('x', { left: 1200, top: 40, width: 80, height: 60 })
    const layerOf = (id?: string) => store().layers.find((l) => l.objectId === id)!
    store().groupLayersIntoFolder([layerOf('x').id, layerOf('b').id], undefined, layerOf('x').id)
    expect(layerOf('b').parentId).toBe(layerOf('x').parentId)
    expect(layerOf(mark.data?.id).parentId).toBe(layerOf('x').parentId)
    expect(mark.data?.markOf).toBe('b')
    expect(frame.data?.layoutOrder).toEqual(['a'])
  })

  it('要素を隠すと、上の書き込みも隠れ、出すと一緒に戻る', () => {
    setupFrame(['a', 'b'])
    const mark = drawOn('a')
    const { id } = store().layers.find((l) => l.objectId === 'a')!
    store().toggleLayerVisibility(id)
    expect(mark.visible).toBe(false)
    store().toggleLayerVisibility(id)
    expect(mark.visible).toBe(true)
    expect(store().layers.every((l) => l.visible)).toBe(true)
  })

  it('先に隠してあった書き込みは、載っている要素を出しても、隠したままにする', () => {
    setupFrame(['a', 'b'])
    const mark = drawOn('a')
    const toggle = (objectId?: string) =>
      store().toggleLayerVisibility(store().layers.find((l) => l.objectId === objectId)!.id)
    toggle(mark.data?.id)
    toggle('a')
    toggle('a')
    expect([mark.visible, board.find('a').visible]).toEqual([false, true])
  })

  it('いまは別の要素をつないでいる線や、別の要素の上へ動かした線は、前に載っていた要素と一緒に隠さない', () => {
    setupFrame(['a', 'b', 'c'])
    const [connector, moved] = [drawOn('b'), drawOn('b')]
    connector.data = { ...connector.data, connect: { start: { id: 'a' }, end: { id: 'c' } } }
    board.select('frame')
    store().setFrameLayout(null)
    moveBy(moved, getSceneBox(board.find('c')).left - getSceneBox(board.find('b')).left - 5)
    store().toggleLayerVisibility(store().layers.find((l) => l.objectId === 'b')!.id)
    expect(board.find('b').visible).toBe(false)
    expect([connector.visible, moved.visible]).toEqual([true, true])
  })

  it('書き込みをまとめたグループを開いている間に要素を隠しても、出すと元に戻る', () => {
    setupFrame(['a', 'b'])
    const marks = [drawOn('b'), drawOn('b')]
    selectObjects(board.canvas, marks)
    store().groupSelection()
    const group = store().layers.find((l) => l.type === 'GROUP')!
    const { id } = store().layers.find((l) => l.objectId === 'b')!
    store().enterGroup(board.find(group.objectId))
    store().toggleLayerVisibility(id)
    store().exitAllGroups()
    expect(board.find(group.objectId).visible).toBe(false)
    store().toggleLayerVisibility(id)
    expect([board.find(group.objectId), ...marks].map((o) => o.visible)).toEqual([true, true, true])
  })

  it('一覧で落とした所に、一緒に移す書き込みがあっても、その場所に入る', () => {
    setupFrame(['a', 'b'])
    const mark = drawOn('b')
    ;['x', 'y'].forEach((id) =>
      board.shape(id, { left: 1200, top: id === 'x' ? 40 : 200, width: 80, height: 60 })
    )
    const layerOf = (id?: string) => store().layers.find((l) => l.objectId === id)!
    const roots = () =>
      store()
        .layers.filter((l) => !l.parentId)
        .map((l) => (l.objectId === mark.data?.id ? 'mark' : l.objectId))
    store().moveLayers([layerOf(mark.data?.id).id], null, 0)
    const [, second] = roots()
    store().moveLayers([layerOf('b').id], null, 1)
    expect(roots().slice(0, 3)).toEqual(['mark', 'b', second])
  })

  it('隠した要素を消しても、一緒に隠れた書き込みが、隠れたまま残らない', () => {
    setupFrame(['a', 'b', 'c'])
    const mark = drawOn('b')
    const layerOf = (id?: string) => store().layers.find((l) => l.objectId === id)!
    store().toggleLayerVisibility(layerOf('b').id)
    store().removeLayers([layerOf('b').id])
    expect(mark.visible).toBe(true)
    expect(layerOf(mark.data?.id).visible).toBe(true)
    expect(mark.data?.isHiddenWithCarrier).toBeUndefined()
  })

  it('グループの中の要素だけを隠したり、外へ出したりしても、上の書き込みが付いて行く', () => {
    setupFrame(['a', 'b', 'c'])
    const mark = drawOn('b')
    selectObjects(board.canvas, [board.find('a'), board.find('b')])
    store().groupSelection()
    const layerOf = (id?: string) => store().layers.find((l) => l.objectId === id)!
    store().toggleLayerVisibility(layerOf('b').id)
    expect(mark.visible).toBe(false)
    store().toggleLayerVisibility(layerOf('b').id)
    expect(mark.visible).toBe(true)
    store().moveLayers([layerOf('b').id], null, 0)
    expect(layerOf(mark.data?.id).parentId).toBeUndefined()
  })

  it('グループの中を編集している間に隠しても、グループに載っている書き込みが一緒に隠れる', () => {
    setupFrame(['a', 'b', 'c'])
    const mark = drawOn('b')
    selectObjects(board.canvas, [board.find('a'), board.find('b')])
    store().groupSelection()
    const group = store().layers.find((l) => l.type === 'GROUP')!
    store().enterGroup(board.find(group.objectId) as fabric.Group)
    store().toggleLayerVisibility(group.id)
    expect(mark.visible).toBe(false)
  })
})

describe('入る所の線', () => {
  it('離したら入る、要素の間に出る', () => {
    const frame = setupFrame(['a', 'b', 'c'])
    const lineFor = (left: number) => {
      const moving = board.find('c')
      moving.set({ left })
      return findDropLine(board.canvas, store().layers, frame, [moving])
    }
    const { left, width } = getSceneBox(board.find('a'))
    const [between] = lineFor(80)!
    expect(between.x).toBeCloseTo(left + width + 8)
    const [first, end] = lineFor(-30)!
    expect(first.x).toBeCloseTo(16)
    expect([first.y, end.y]).toEqual([24, getSceneBox(frame).height - 24])
  })

  it('自動で並べていないフレームや、ほかに何も無いフレームでは出ない', () => {
    const frame = setupFrame(['a'])
    expect(findDropLine(board.canvas, store().layers, frame, [board.find('a')])).toBeNull()
    board.select('frame')
    store().setFrameLayout(null)
    board.shape('b', { left: 30, top: 30, width: 10, height: 10 })
    expect(findDropLine(board.canvas, store().layers, frame, [board.find('b')])).toBeNull()
  })
})

describe('部品の中のフレーム', () => {
  it('覚えた順で部品になり、切り離しても、編集しても、その順のまま', async () => {
    setupFrame(['a', 'b'])
    // 順を変えずに、位置だけでは順が決まらない大きさにする
    board.find('a').set({ width: 600 })
    const nodes = captureNodes(board.canvas.getObjects(), store())
    expect(nodes.find((n) => n.data?.id === 'frame')?.data?.frame?.members).toEqual(['a', 'b'])
    store().settleFrames()
    await board.create('frame')
    const instance = board.instances()[0]
    const widths = childrenOf(instance)
      .filter((o) => !o.data?.frame)
      .sort((x, y) => getSceneBox(x).left - getSceneBox(y).left)
      .map((o) => Math.round(o.width ?? 0))
    expect(widths).toEqual([600, 80])
    board.canvas.setActiveObject(instance)
    await store().startComponentEdit()
    const frame = board.canvas.getObjects().find((o) => o.data?.type === 'frame')!
    const [first] = frame.data!.layoutOrder!
    expect(Math.round(board.find(first).width ?? 0)).toBe(600)
    resizeObjectTo(board.find(first), { width: 900 })
    store().settleFrames()
    expect(frame.data!.layoutOrder![0]).toBe(first)
  })
})
