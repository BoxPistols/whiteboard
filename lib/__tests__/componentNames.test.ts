import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
import type { Layer } from '@/types'
import type { ComponentDefinition } from '../components/componentTypes'
import { labelNodes } from '../components/nodeLabels'
import { listEditableNodes } from '../components/nodePaths'
import { selectObjects } from '../editor/objectGraph'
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

const nameOf = (id: string) => store().layers.find((l) => l.objectId === id)?.name
const names = () => store().layers.map((l) => l.name)
const rename = (id: string, name: string) => {
  const layer = store().layers.find((l) => l.objectId === id)
  if (!layer) throw new Error(`レイヤーが無い: ${id}`)
  store().updateLayerName(layer.id, name)
}
const labels = (definition: ComponentDefinition) =>
  labelNodes(listEditableNodes(definition.node).map(({ node }) => node))

const addShapes = (...ids: string[]) =>
  ids.forEach((id, i) => board.shape(id, { left: i * 100, top: 0, width: 80, height: 60 }))

const edit = async () => {
  await store().startComponentEdit()
  const edited = names()
  await store().finishComponentEdit()
  return edited
}

describe('部品の中の要素の名前', () => {
  it('利用者が付けた名前は、編集しても切り離しても残る。自動で付いた名前は、付け直す', async () => {
    addShapes('a', 'b', 'c')
    rename('a', '背景')
    rename('b', '写真の枠')
    const definition = await board.create('a', 'b', 'c')
    expect(labels(definition)).toEqual(['背景', '写真の枠', '長方形'])
    expect(await edit()).toEqual(['長方形 1', '写真の枠', '背景'])
    // 開き直しても同じ
    expect(await edit()).toEqual(['長方形 1', '写真の枠', '背景'])
    store().detachInstance()
    expect(names()).toEqual(['部品 1', '長方形 1', '写真の枠', '背景'])
    // ボードではレイヤーの方が名前を持つ
    expect(childrenOf(board.active()).some((o) => o.data?.name)).toBe(false)
  })

  it('編集中に付け直した名前を引き継ぐ', async () => {
    addShapes('a', 'b')
    rename('a', '背景')
    const { id } = await board.create('a', 'b')
    await store().startComponentEdit()
    const [, back] = store().layers
    store().updateLayerName(back.id, '下地')
    await store().finishComponentEdit()
    expect(labels(board.definition(id))).toEqual(['下地', '長方形'])
  })

  it('グループの中の要素も、付けた名前のまま戻る', async () => {
    addShapes('a', 'b', 'c')
    rename('a', '影')
    board.select('a', 'b')
    store().groupSelection()
    const group = board.active().data!.id!
    rename(group, '写真')
    await board.create(group, 'c')
    expect(await edit()).toEqual(['長方形 2', '写真', '長方形 1', '影'])
  })

  it('部品の中の部品は、元の部品の名前で呼ぶ。利用者が付けた名前なら、それを使う', async () => {
    addShapes('a', 'b')
    const inner = await board.create('a')
    store().renameComponent(inner.id, 'アイコン')
    const first = board.active().data!.id!
    await store().insertInstance(inner.id)
    const second = board.active().data!.id!
    rename(second, '右のアイコン')
    await board.create(first, second, 'b')
    expect(await edit()).toEqual(['右のアイコン', '長方形 1', 'アイコン'])
    // 置いてある部品の中の名前も、元の部品に付いてくる
    store().renameComponent(inner.id, '印')
    expect(await edit()).toEqual(['右のアイコン', '長方形 1', '印'])
  })

  it('名前を持たない前のデータは、種類の名前にし、同じ種類が並ぶときだけ番号を付ける', async () => {
    addShapes('a', 'b')
    board.text('t', '送信', 0, 100)
    const definition = await board.create('a', 'b', 't')
    expect(labels(definition)).toEqual(['長方形 1', '長方形 2', '文字'])
  })

  it('部品をじかにグループ解除しても、名前は残り、番号は重ならない', async () => {
    addShapes('a', 'b', 'c')
    rename('a', '背景')
    await board.create('a', 'b', 'c')
    store().ungroupSelection()
    expect(names()).toEqual(['長方形 2', '長方形 1', '背景'])
  })
})

describe('部品の名前を変えたとき', () => {
  const PAGES = { currentPageId: 'here' }
  const instanceNode = (id: string, componentId: string) => ({
    type: 'group',
    data: { id, type: 'instance', componentId },
    objects: [],
  })
  const layerOf = (objectId: string, name: string): Layer => ({
    id: objectId,
    objectId,
    name,
    type: 'INSTANCE',
    visible: true,
    locked: false,
    isAutoNamed: false,
  })
  // もう1つのページに、部品を3つと、同じ名前の四角を置いておく
  const withOtherPage = (componentId: string, name: string) => {
    const objects = [
      instanceNode('x', componentId),
      { type: 'group', data: { id: 'g' }, objects: [instanceNode('y', componentId)] },
      instanceNode('z', componentId),
      { type: 'rect', data: { id: 'r' } },
    ]
    const layers = [
      layerOf('x', name),
      layerOf('y', `${name}のコピーのコピー`),
      layerOf('z', '自分で付けた名前'),
      layerOf('r', name),
    ]
    useCanvasStore.setState({
      ...PAGES,
      pages: [
        { id: 'here', name: '1', canvasData: null, layers: [] },
        { id: 'there', name: '2', canvasData: JSON.stringify({ objects }), layers },
      ],
    })
  }
  const otherNames = () => store().pages[1].layers.map((l) => l.name)

  it('その名前だったレイヤーも、すべてのページで変わる。利用者が付けた名前は残る', async () => {
    addShapes('a', 'b')
    const { id } = await board.create('a')
    const placed = board.active().data!.id!
    await store().insertInstance(id)
    const own = board.active().data!.id!
    rename(own, '見出しの横')
    // グループの中にあるものも
    board.select(placed, 'b')
    store().groupSelection()
    withOtherPage(id, '部品 1')
    store().renameComponent(id, '送信ボタン')
    expect(nameOf(placed)).toBe('送信ボタン')
    expect(nameOf(own)).toBe('見出しの横')
    expect(otherNames()).toEqual(['送信ボタン', '送信ボタン', '自分で付けた名前', '部品 1'])
  })

  it('取り消すと、どのページの名前も戻る', async () => {
    addShapes('a')
    const { id } = await board.create('a')
    const placed = board.active().data!.id!
    withOtherPage(id, '部品 1')
    store().saveHistory()
    store().renameComponent(id, '送信ボタン')
    store().flushHistory()
    await board.undo()
    expect(store().components[0].name).toBe('部品 1')
    expect(nameOf(placed)).toBe('部品 1')
    expect(otherNames()).toEqual(['部品 1', '部品 1', '自分で付けた名前', '部品 1'])
    await board.redo()
    expect(nameOf(placed)).toBe('送信ボタン')
    expect(otherNames()[0]).toBe('送信ボタン')
  })

  it('読み取れないページがあっても、ほかの名前は変わる', async () => {
    addShapes('a')
    const { id } = await board.create('a')
    const placed = board.active().data!.id!
    const layers = [layerOf('x', '部品 1')]
    useCanvasStore.setState({
      ...PAGES,
      pages: [
        { id: 'here', name: '1', canvasData: null, layers: [] },
        { id: 'broken', name: '2', canvasData: '{', layers },
      ],
    })
    store().renameComponent(id, '送信ボタン')
    expect(nameOf(placed)).toBe('送信ボタン')
    expect(store().pages[1].layers).toBe(layers)
  })

  it('編集の途中で変えても、終えたときの名前がそろう', async () => {
    addShapes('a')
    const { id } = await board.create('a')
    await store().startComponentEdit()
    store().renameComponent(id, '送信ボタン')
    await store().finishComponentEdit()
    expect(names()).toEqual(['送信ボタン'])
  })

  it('部品を複製しても、部品の名前のまま。付けた名前には「のコピー」が付く', async () => {
    addShapes('a')
    const { id } = await board.create('a')
    await store().duplicateSelection()
    expect(names()).toEqual(['部品 1', '部品 1'])
    await store().insertInstance(id)
    rename(board.active().data!.id!, '見出しの横')
    selectObjects(board.canvas, [board.active()])
    await store().duplicateSelection()
    expect(names()[0]).toBe('見出しの横のコピー')
  })
})
