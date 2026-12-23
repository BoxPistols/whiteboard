import { beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import type { Layer } from '@/types'
import { setupCanvasContext } from '@/tests/canvasContext'
import { selectObjects } from '../editor/objectGraph'
import { childrenOf, getLayerTree } from '../editor/layerTree'
import { getSceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'

const store = () => useCanvasStore.getState()
const isFrameId = (id: string): boolean => id === id.toUpperCase()

let canvas: fabric.Canvas

// 'F a b x' のように、背面から順に書く。大文字はフレームで、parents に中身の所属を書く
const setup = (order: string, parents: Record<string, string> = {}) => {
  const ids = order.split(' ')
  const layers = ids.map(
    (id): Layer => ({
      id,
      objectId: id,
      name: id,
      type: isFrameId(id) ? 'SECTION' : 'RECTANGLE',
      visible: true,
      locked: false,
      parentId: parents[id],
      children: [],
    })
  )
  ids.forEach((id) => {
    const size = isFrameId(id) ? 100 : 10
    const data = isFrameId(id) ? { id, type: 'frame' as const } : { id }
    canvas.add(new fabric.Rect({ left: 0, top: 0, width: size, height: size, data }))
  })
  useCanvasStore.setState({ layers: [...layers].reverse() })
}
const select = (ids: string) =>
  selectObjects(
    canvas,
    canvas.getObjects().filter((o) => ids.split(' ').includes(o.data?.id ?? ''))
  )

// 複製した側の名前には「'」を付けて、ボードの奥から手前の順に並べる
const shortName = (layer?: Layer): string =>
  layer ? (layer.id.length > 1 ? `${layer.name[0]}'` : layer.name) : '?'
const onBoard = (): string =>
  canvas
    .getObjects()
    .map((o) => shortName(store().layers.find((l) => l.objectId === o.data?.id)))
    .join(' ')
const inList = (): string => {
  const tree = getLayerTree(store().layers)
  const visit = (parentId: string | null): string[] =>
    childrenOf(tree, parentId).flatMap((l) => [...visit(l.id), shortName(l)])
  return visit(null).reverse().join(' ')
}

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 800, height: 600 })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    selectedLayerIds: [],
    clipboard: null,
    componentEdit: null,
    openGroupIds: [],
  })
})

describe('複製の重なり順', () => {
  it('選んだ中でいちばん手前のもののすぐ上に、続けて置く', async () => {
    setup('a b c d')
    select('a c')
    await store().duplicateSelection()
    expect(onBoard()).toBe("a b c a' c' d")
  })

  it('フレームは、中身も含めた元のかたまりの上に置く', async () => {
    setup('F a b x', { a: 'F', b: 'F' })
    select('F')
    await store().duplicateSelection()
    expect(onBoard()).toBe("F a b F' a' b' x")
    expect(inList()).toBe(onBoard())
  })
})

describe('Alt を押したドラッグ', () => {
  // 残した側が元の要素になり、動かした側が複製になる
  it('残した側は、間にあるものとの重なりも変えない', async () => {
    setup('a b c')
    select('a c')
    await store().leaveCopies({ x: 50, y: 0 })
    expect(onBoard()).toBe("a a' b c c'")
  })

  it('フレームは、中身ごと動かした側の奥に残す', async () => {
    setup('x F a b', { a: 'F', b: 'F' })
    select('F')
    await store().leaveCopies({ x: 50, y: 0 })
    expect(onBoard()).toBe("x F a b F' a' b'")
    expect(inList()).toBe(onBoard())
  })

  it('フレームの見出しは、残した側も動かした側も、一覧の名前と同じになる', async () => {
    setup('F')
    const [frame] = canvas.getObjects()
    frame.data = { ...frame.data, name: 'F' }
    select('F')
    await store().leaveCopies({ x: 50, y: 0 })
    const nameInList = (o: fabric.Object) =>
      store().layers.find((l) => l.objectId === o.data?.id)?.name
    const titles = canvas.getObjects().map((o) => o.data?.name)
    expect(titles).toEqual(canvas.getObjects().map(nameInList))
    expect(titles[0]).toBe('F')
  })

  it('続けて複製すると、同じ間隔で並ぶ', async () => {
    setup('a b')
    canvas.getObjects()[1].set({ top: 40 }).setCoords()
    select('a b')
    canvas.getActiveObject()?.set({ left: 50 }).setCoords()
    await store().leaveCopies({ x: 50, y: 0 })
    await store().duplicateSelection()
    const lefts = canvas.getObjects().map((o) => getSceneBox(o).left)
    expect(lefts.sort((a, b) => a - b)).toEqual([0, 0, 50, 50, 100, 100])
  })
})

describe('フォルダの切り取り', () => {
  it('中身を写したフォルダは残さない。空のフォルダは写せないので残す', () => {
    setup('a b')
    const folder = (id: string): Layer => ({
      ...store().layers[0],
      id,
      objectId: id,
      name: id,
      type: 'FRAME',
    })
    useCanvasStore.setState({
      layers: [
        folder('空'),
        folder('入'),
        ...store().layers.map((l) => ({ ...l, parentId: '入' })),
      ],
      selectedLayerIds: ['空', '入'],
    })
    select('a b')
    useCanvasStore.setState({ selectedLayerIds: ['空', '入'] })
    expect(store().cutSelection()?.objects).toHaveLength(2)
    expect(store().layers.map((l) => l.name)).toEqual(['空'])
  })
})
