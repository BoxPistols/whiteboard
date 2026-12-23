import type { fabric } from 'fabric'
import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
import { canRunCommand, runCommand } from '../commands/commands'
import type { ComponentDefinition } from '../components/componentTypes'
import { recordInstanceResize } from '../components/instanceChanges'
import { labelNodes } from '../components/nodeLabels'
import { findNode, listEditableNodes } from '../components/nodePaths'
import type { FrameLayout } from '../frames/frameTypes'
import { getSceneBox } from '../geometry/absolute'
import { getObjectSize, resizeObjectTo } from '../geometry/resize'
import { useCanvasStore } from '../store'
import { startTextEditing } from '../text/inlineEditor'
import { getActiveEditor } from '../text/writing'
import type { TokensData } from '../tokens/tokenTypes'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

const ROW: FrameLayout = { direction: 'row', gap: 10, padding: 20, align: 'center' }

// 四角を2つ入れたフレームを1つ置く
const addFrame = () => {
  board.shape('a', { left: 20, top: 20, width: 50, height: 40 })
  board.shape('b', { left: 100, top: 20, width: 50, height: 40 })
  return board.frame('frame', { left: 0, top: 0, width: 200, height: 100 })
}

// 文字の右に四角が並ぶフレームを1つ置く
const addRow = () => {
  board.text('t', 'ab', 30, 30)
  board.shape('s', { left: 120, top: 20, width: 50, height: 40 })
  const frame = board.frame('frame', { left: 0, top: 0, width: 200, height: 100 })
  board.select('frame')
  store().setFrameLayout(ROW)
  return frame
}

const layerOf = (obj: fabric.Object | undefined) =>
  store().layers.find((l) => l.objectId === obj?.data?.id)
const nameOf = (obj: fabric.Object | undefined) => layerOf(obj)?.name
const frames = () => board.canvas.getObjects().filter((o) => o.data?.type === 'frame')
const membersOf = (frame: fabric.Object) =>
  store()
    .layers.filter((l) => l.parentId === layerOf(frame)?.id)
    .map((l) => board.find(l.objectId))
const rename = (id: string, name: string) =>
  store().updateLayerName(layerOf(board.find(id))!.id, name)

// 横に並んだ中身の間隔と、枠までの余白
const spacingOf = (frame: fabric.Object, items: fabric.Object[]) => {
  const outer = getSceneBox(frame)
  const boxes = items.map(getSceneBox).sort((a, b) => a.left - b.left)
  const last = boxes[boxes.length - 1]
  return {
    before: boxes[0].left - outer.left,
    gaps: boxes.slice(1).map((box, i) => box.left - (boxes[i].left + boxes[i].width)),
    after: outer.left + outer.width - (last.left + last.width),
  }
}
const expectRow = (frame: fabric.Object, items: fabric.Object[], scale = 1) => {
  const { before, gaps, after } = spacingOf(frame, items)
  expect(before).toBeCloseTo(ROW.padding * scale)
  gaps.forEach((gap) => expect(gap).toBeCloseTo(ROW.gap * scale))
  expect(after).toBeCloseTo(ROW.padding * scale)
}
const expectRowIn = (instance: fabric.Object, scale = 1) => {
  const [frame, ...items] = childrenOf(instance)
  expectRow(frame, items, scale)
  // 部品の枠は、フレームにぴったり合う
  const { width, height } = getSceneBox(frame)
  expect(getObjectSize(instance).width).toBeCloseTo(width)
  expect(getObjectSize(instance).height).toBeCloseTo(height)
}

// 部品の中の文字を指すキー
const textKey = (definition: ComponentDefinition) => {
  const node = listEditableNodes(definition.node).find((n) => n.node.type === 'textbox')
  if (!node) throw new Error('文字が無い')
  return node.key
}

// ボードの上で、部品の中の文字を書き換える（書き終えてはいない）
const write = (instance: fabric.Object, node: fabric.Object, text: string) => {
  startTextEditing(board.canvas, node, { instance })
  const editor = getActiveEditor(board.canvas)!
  editor.set({ text })
  editor.fire('changed')
}

describe('フレームを部品にする', () => {
  it('フレームを1つだけ選んでも、中身ごと1つの部品になる', async () => {
    const outer = getObjectSize(addFrame())
    board.select('frame')
    expect(canRunCommand('createComponent')).toBe(true)
    // まとめる相手が無いため、グループにする操作は使えないまま
    expect(canRunCommand('group')).toBe(false)
    runCommand('createComponent')
    await vi.waitFor(() => expect(store().components).toHaveLength(1))
    expect(board.canvas.getObjects()).toHaveLength(1)
    expect(childrenOf(board.active())).toHaveLength(3)
    expect(getObjectSize(board.active())).toEqual(outer)
    expect(store().components[0].name).toBe('部品 1')
  })

  it('利用者が名前を付けたフレームなら、その名前の部品になる', async () => {
    addFrame()
    rename('frame', 'カード')
    expect((await board.create('frame')).name).toBe('カード')
  })

  it('置いた部品の中では、フレームとして働かない。呼び名は「フレーム」のまま', async () => {
    addFrame()
    const definition = await board.create('frame')
    const [frame] = childrenOf(board.active())
    expect(frame.data?.type).toBeUndefined()
    expect(store().layers).toHaveLength(1)
    const nodes = listEditableNodes(definition.node).map(({ node }) => node)
    expect(labelNodes(nodes)).toEqual(['フレーム', '長方形 1', '長方形 2'])
  })
})

describe('フレームを含む部品の編集', () => {
  it('始めると、名前・並べ方・中身がそろったフレームに戻る', async () => {
    addRow()
    rename('frame', '見出し')
    board.shape('c', { left: 400, top: 0, width: 50, height: 40 })
    await board.create('frame', 'c')
    await store().startComponentEdit()
    const [frame] = frames()
    expect(frame.data).toMatchObject({ type: 'frame', name: '見出し', layout: ROW })
    expect(frame.data?.frame).toBeUndefined()
    // 傾けられない、フレームのふるまいも戻る
    expect(frame.lockRotation).toBe(true)
    expect(nameOf(frame)).toBe('見出し')
    expect(membersOf(frame).map((o) => o.type)).toEqual(['rect', 'textbox'])
  })

  it('名前を付けていないフレームは、自動の名前になり、見出しにも出る', async () => {
    addFrame()
    await board.create('frame')
    await store().startComponentEdit()
    expect(nameOf(frames()[0])).toBe('フレーム 1')
    expect(frames()[0].data?.name).toBe('フレーム 1')
    expect(layerOf(frames()[0])?.isAutoNamed).toBe(true)
  })

  it('編集中も並べ直し、終えると、置いてあるものにも伝わる', async () => {
    addRow()
    const { id } = await board.create('frame')
    await store().insertInstance(id)
    const placed = board.active()
    await store().startComponentEdit()
    const [frame] = frames()
    const shape = membersOf(frame).find((o) => o.type === 'rect')!
    shape.set({ width: 90 })
    board.canvas.fire('object:modified', { target: shape })
    store().settleFrames([shape])
    expectRow(frame, membersOf(frame))
    await store().finishComponentEdit()
    const others = board.instances()
    expect(others).toHaveLength(2)
    expect(others).toContain(board.active())
    expect(others).not.toContain(placed)
    others.forEach((o) => {
      expectRowIn(o)
      expect(getSceneBox(childrenOf(o)[2]).width).toBeCloseTo(90)
    })
  })

  it('編集中に足した要素は、下にあるフレームの中身になる', async () => {
    addFrame()
    const { id } = await board.create('frame')
    await store().startComponentEdit()
    const { left, top } = getSceneBox(frames()[0])
    board.shape('c', { left: left + 20, top: top + 70, width: 20, height: 20 })
    expect(membersOf(frames()[0])).toContain(board.find('c'))
    await store().finishComponentEdit()
    const [frame, ...items] = listEditableNodes(board.definition(id).node).map(({ node }) => node)
    expect(frame.data?.frame?.members).toEqual(items.map((node) => node.data?.nodeId))
  })

  it('フレームの情報を持たない前のデータは、ふつうの四角のまま開く', async () => {
    addFrame()
    const definition = await board.create('frame')
    const objects = definition.node.objects!.map((node) => {
      const { frame: _frame, ...data } = node.data ?? {}
      return { ...node, data }
    })
    useCanvasStore.setState({
      components: [{ ...definition, node: { ...definition.node, objects } }],
    })
    await store().startComponentEdit()
    expect(frames()).toHaveLength(0)
    expect(store().layers.map((l) => l.type)).toEqual(['RECTANGLE', 'RECTANGLE', 'RECTANGLE'])
  })
})

describe('フレームを含む部品を切り離す', () => {
  it('中身がフレーム1つなら、部品の名前を引き継いだフレームに戻る', async () => {
    addRow()
    const { id } = await board.create('frame')
    store().renameComponent(id, '送信ボタン')
    const before = getSceneBox(board.active())
    const instanceId = board.active().data!.id!
    board.shape('x', { left: 600, top: 0, width: 50, height: 40 })
    const line = board.arrow('line', [600, 20], [200, 20])
    line.data = { ...line.data, connect: { start: { id: 'x' }, end: { id: instanceId } } }
    board.select(instanceId)
    store().detachInstance()
    const [frame] = frames()
    expect(board.active()).toBe(frame)
    expect(nameOf(frame)).toBe('送信ボタン')
    expect(frame.data).toMatchObject({ name: '送信ボタン', layout: ROW })
    expect(getSceneBox(frame)).toEqual(before)
    expectRow(frame, membersOf(frame))
    expect(board.instances()).toHaveLength(0)
    // つながっていた線は、フレームにつながったまま
    expect(line.data?.connect?.end?.id).toBe(frame.data?.id)
    // 取り消すと、1回で部品に戻る
    await vi.waitFor(() => expect(store().canUndo()).toBe(true))
    await board.undo()
    expect(frames()).toHaveLength(0)
    expect(board.instances()).toHaveLength(1)
    expect(store().layers.map((l) => l.name)).toContain('送信ボタン')
  })

  it('ほかの要素もあれば、まとめずに、フレームと一緒に選ぶ', async () => {
    addFrame()
    board.text('t', '説明', 0, 200)
    await board.create('frame', 't')
    const boxes = childrenOf(board.active()).map(getSceneBox)
    store().detachInstance()
    expect(board.canvas.getObjects()).toHaveLength(4)
    const [frame] = frames()
    expect(membersOf(frame)).toHaveLength(2)
    expect(board.canvas.getActiveObjects().map((o) => o.type)).toEqual(['rect', 'textbox'])
    expect(board.canvas.getActiveObjects()).toContain(frame)
    board.canvas.discardActiveObject()
    board.canvas.getObjects().forEach((o, i) => {
      expect(getSceneBox(o).left).toBeCloseTo(boxes[i].left)
      expect(getSceneBox(o).top).toBeCloseTo(boxes[i].top)
    })
  })

  it.each([
    ['傾けて置いたもの', () => board.active().set({ angle: 30 })],
    ['裏返して置いたもの', () => board.active().set({ flipX: true })],
    ['半透明で置いたもの', () => board.active().set({ opacity: 0.5 })],
    [
      '別のフレームの中に置いたもの',
      () => {
        const { id } = board.active().data!
        board.frame('outer', { left: -50, top: -50, width: 400, height: 400 })
        board.select(id!)
      },
    ],
  ])('%sは、フレームにできないため、グループになる', async (_name, prepare) => {
    addFrame()
    await board.create('frame')
    prepare()
    const kept = frames().length
    store().detachInstance()
    expect(board.active().type).toBe('group')
    expect(frames()).toHaveLength(kept)
    expect(childrenOf(board.active()).every((o) => !o.data?.frame && !o.data?.type)).toBe(true)
  })

  it('大きさを決めて置いたものは、見た目を保ち、並べ方だけをやめる', async () => {
    addRow()
    await board.create('frame')
    const instance = board.active()
    resizeObjectTo(instance, { width: 300 })
    recordInstanceResize(instance, undefined, ['width'])
    const boxes = childrenOf(instance).map(getSceneBox)
    store().detachInstance()
    const [frame] = frames()
    expect(frame.data?.layout).toBeUndefined()
    expect(membersOf(frame)).toHaveLength(2)
    board.canvas.getObjects().forEach((o, i) => {
      expect(getSceneBox(o).left).toBeCloseTo(boxes[i].left)
      expect(getSceneBox(o).width).toBeCloseTo(boxes[i].width)
    })
  })

  it('グループ解除に含めたときも、フレームに戻る', async () => {
    addFrame()
    await board.create('frame')
    const instanceId = board.active().data!.id!
    board.shape('c', { left: 400, top: 0, width: 50, height: 40 })
    board.shape('d', { left: 500, top: 0, width: 50, height: 40 })
    board.select('c', 'd')
    store().groupSelection()
    board.select(instanceId, board.active().data!.id!)
    runCommand('ungroup')
    expect(frames()).toHaveLength(1)
    expect(membersOf(frames()[0])).toHaveLength(2)
    expect(board.canvas.getObjects()).toHaveLength(5)
  })
})

describe('置いた先で文字を変えたとき', () => {
  it('並べ方に従って並べ直し、枠も伸びる。左上は動かない', async () => {
    addRow()
    const definition = await board.create('frame')
    const instance = board.active()
    const before = getSceneBox(instance)
    store().setInstanceOverride(textKey(definition), { text: 'abcdefgh' })
    const after = getSceneBox(instance)
    expect(after.width).toBeGreaterThan(before.width)
    expect(after.left).toBeCloseTo(before.left)
    expect(after.top).toBeCloseTo(before.top)
    expectRowIn(instance)
    // 短くすれば縮む
    store().setInstanceOverride(textKey(definition), { text: 'a' })
    expect(getSceneBox(instance).width).toBeLessThan(before.width)
    expectRowIn(instance)
  })

  it('とても長くしても、並ぶ順は入れ替わらない', async () => {
    addRow()
    const definition = await board.create('frame')
    store().setInstanceOverride(textKey(definition), { text: 'とても長い文字を入れたとき' })
    const [, text, shape] = childrenOf(board.active())
    expect(text.type).toBe('textbox')
    expect(getSceneBox(shape).left).toBeGreaterThan(getSceneBox(text).left)
    expectRowIn(board.active())
  })

  it('元の部品を直した後も、変えた文字のまま並べ直す', async () => {
    addRow()
    const definition = await board.create('frame')
    const instanceId = board.active().data!.id!
    store().setInstanceOverride(textKey(definition), { text: 'abcdefgh' })
    await store().insertInstance(definition.id)
    await store().startComponentEdit()
    const [frame] = frames()
    const shape = membersOf(frame).find((o) => o.type === 'rect')!
    shape.set({ width: 90 })
    store().settleFrames([shape])
    await store().finishComponentEdit()
    const instance = board.find(instanceId)
    const [, text, resized] = childrenOf(instance)
    expect((text as fabric.Textbox).text).toBe('abcdefgh')
    expect(getSceneBox(resized).width).toBeCloseTo(90)
    expectRowIn(instance)
  })

  it('幅を決めて置いたものは、並べ直した後に、その幅に合わせる', async () => {
    addRow()
    const definition = await board.create('frame')
    const instance = board.active()
    resizeObjectTo(instance, { width: 400 })
    recordInstanceResize(instance, undefined, ['width'])
    const shapeLeft = () => getSceneBox(childrenOf(instance)[2]).left
    const before = shapeLeft()
    await store().setInstanceOverride(textKey(definition), { text: 'abcdefgh' })
    // 要素そのものは替わらず、選んだまま続けられる
    expect(board.active()).toBe(instance)
    expect(getObjectSize(instance).width).toBeCloseTo(400, 0)
    expect(shapeLeft()).toBeGreaterThan(before)
    // 開き直したときと同じ並びになっている
    const shown = childrenOf(instance).map(getSceneBox)
    instance.data = { ...instance.data, componentVersion: 0 }
    await store().syncCanvasInstances()
    expect(childrenOf(instance).map(getSceneBox)).toEqual(shown)
  })

  it('ボードの上で書いている間も並べ直し、書いている所は動かない', async () => {
    addRow()
    const definition = await board.create('frame')
    const instance = board.active()
    const node = findNode(instance, textKey(definition))!
    const { left } = getSceneBox(node)
    write(instance, node, 'abcdefgh')
    expectRowIn(instance)
    expect(findNode(instance, textKey(definition))).toBe(node)
    expect(getSceneBox(node).left).toBeCloseTo(left)
    store().commitEdits()
    expect(board.active()).toBe(instance)
    expectRowIn(instance)
  })

  it('幅を決めて置いたものは、書き終えてから並べ直す', async () => {
    addRow()
    const definition = await board.create('frame')
    const instance = board.active()
    resizeObjectTo(instance, { width: 400 })
    recordInstanceResize(instance, undefined, ['width'])
    const key = textKey(definition)
    const node = findNode(instance, key)!
    write(instance, node, 'abcdefgh')
    expect(findNode(instance, key)).toBe(node)
    store().commitEdits()
    await vi.waitFor(() => expect(findNode(instance, key)).not.toBe(node))
    expect((findNode(instance, key) as fabric.Textbox).text).toBe('abcdefgh')
    expect(getObjectSize(instance).width).toBeCloseTo(400, 0)
  })

  it('線や文字ごと拡大して置いたものは、間隔も同じだけ拡大して並べる', async () => {
    addRow()
    const definition = await board.create('frame')
    const instance = board.active()
    instance.data = { ...instance.data, styleScale: 2, componentVersion: 0 }
    await store().syncCanvasInstances()
    expectRowIn(instance, 2)
    store().setInstanceOverride(textKey(definition), { text: 'abcdefgh' })
    expectRowIn(instance, 2)
  })

  it('中にある部品の文字を変えたら、外側の並びも空ける', async () => {
    addRow()
    const inner = await board.create('frame')
    const innerId = board.active().data!.id!
    board.shape('x', { left: 400, top: 20, width: 50, height: 40 })
    board.frame('outer', { left: -50, top: -50, width: 600, height: 300 })
    board.select('outer')
    store().setFrameLayout(ROW)
    expect(membersOf(board.find('outer'))).toContain(board.find(innerId))
    const outer = await board.create('outer')
    const placed = board.active()
    const [, nested] = outer.node.objects!
    const key = `${nested.data?.nodeId}/${textKey(inner)}`
    expect(findNode(placed, key)?.type).toBe('textbox')
    const before = getSceneBox(placed)
    store().setInstanceOverride(key, { text: 'abcdefgh' })
    expect(getSceneBox(placed).width).toBeGreaterThan(before.width)
    expectRowIn(placed)
    expectRowIn(childrenOf(placed)[1])
  })

  it('トークンで文字の大きさが変わったときも並べ直し、左上は動かない', async () => {
    addRow()
    const text = board.find('t')
    text.data = { ...text.data, tokenRefs: { fontSize: 'size' } }
    const tokensOf = (value: number): TokensData => ({
      ...store().tokensData,
      tokens: [
        { id: 'size', collectionId: 'c', name: '本文', type: 'number', values: { light: value } },
      ],
    })
    await board.create('frame')
    const instance = board.active()
    const before = getSceneBox(instance)
    for (const size of [40, 12, 40]) {
      useCanvasStore.setState({ tokensData: tokensOf(size) })
      await store().syncCanvasInstances()
      expectRowIn(instance)
      expect(getSceneBox(instance).left).toBeCloseTo(before.left)
      expect(getSceneBox(instance).top).toBeCloseTo(before.top)
    }
  })
})

describe('並べ方のある部品の大きさを変える', () => {
  const sizesOf = (items: fabric.Object[]) => items.map(getObjectSize)
  const createRow = async () => {
    addRow()
    await board.create('frame', 't', 's')
    const instance = board.instances()[0]
    const [, ...items] = childrenOf(instance)
    return { instance, items, sizes: sizesOf(items) }
  }

  it('幅を広げても、中身は伸びず、間隔を保ったまま真ん中に残る', async () => {
    const { instance, items, sizes } = await createRow()
    resizeObjectTo(instance, { width: 400 })
    const [frame] = childrenOf(instance)
    const { before, gaps, after } = spacingOf(frame, items)
    expect(getObjectSize(instance).width).toBeCloseTo(400)
    expect(sizesOf(items)).toEqual(sizes)
    expect(gaps[0]).toBeCloseTo(ROW.gap)
    expect(before).toBeCloseTo(after)
  })

  it('中身がはみ出すところまでは縮まない', async () => {
    const { instance, items, sizes } = await createRow()
    resizeObjectTo(instance, { width: 10 })
    const [frame] = childrenOf(instance)
    const { before, gaps, after } = spacingOf(frame, items)
    expect(sizesOf(items)).toEqual(sizes)
    expect(gaps[0]).toBeCloseTo(ROW.gap)
    expect(before).toBeCloseTo(0)
    expect(after).toBeCloseTo(0)
  })

  it('並べる向きと交わる向きでは、揃え方のとおりに置く', async () => {
    const { instance } = await createRow()
    resizeObjectTo(instance, { height: 300 })
    const [frame, ...items] = childrenOf(instance)
    const middle = ({ top, height }: { top: number; height: number }) => top + height / 2
    items.forEach((item) =>
      expect(middle(getSceneBox(item))).toBeCloseTo(middle(getSceneBox(frame)))
    )
  })
})
