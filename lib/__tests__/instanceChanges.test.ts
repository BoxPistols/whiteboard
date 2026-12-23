import { fabric } from 'fabric'
import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
import { canRunCommand, runCommand } from '../commands/commands'
import { selectedObjectsOf } from '../editor/objectProps'
import { getObjectSize } from '../geometry/resize'
import { isInOpenGroup } from '../groups/groupEditing'
import { recordInstanceResize } from '../slices/componentsSlice'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const RED = '#ff0000'
const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

// 幅100・高さ50の四角1つの部品を作り、もう1つ置いて選んだ状態にする
const placeCard = async () => {
  board.shape('card', { left: 0, top: 0, width: 100, height: 50 })
  board.shape('dot', { left: 0, top: 0, width: 10, height: 10 })
  const definition = await board.create('card', 'dot')
  const source = board.active().data!.id!
  await store().insertInstance(definition.id, { x: 600, y: 300 })
  return { definition, source, placed: board.active() }
}

// 元の部品の下に四角を足して、高さを50から100に伸ばす
const growDefinition = async (source: string) => {
  board.select(source)
  await store().startComponentEdit()
  const { left = 0, top = 0 } = board.canvas.getObjects().find((o) => o.type === 'rect')!
  board.shape('added', { left, top: top + 50, width: 100, height: 50 })
  await store().finishComponentEdit()
}

describe('置いた先で変えた大きさ', () => {
  it('幅だけを変えたら、元の部品が縦に伸びたとき、高さは一緒に伸びる', async () => {
    const { source, placed } = await placeCard()
    store().updateObjectProperty('width', 200)
    expect(placed.data?.size).toEqual({ width: 200 })
    await growDefinition(source)
    expect(getObjectSize(placed)).toEqual({ width: 200, height: 100 })
  })

  it('高さだけを変えたら、元の部品が縦に伸びても、決めた高さのまま残る', async () => {
    const { source, placed } = await placeCard()
    store().updateObjectProperty('height', 80)
    expect(placed.data?.size).toEqual({ height: 80 })
    await growDefinition(source)
    expect(getObjectSize(placed)).toEqual({ width: 100, height: 80 })
  })

  it('縦横比を固定していれば、幅を入れても両方が残る', async () => {
    const { placed } = await placeCard()
    store().setLockAspect(true)
    store().updateObjectProperty('width', 200)
    expect(placed.data?.size).toEqual({ width: 200, height: 100 })
  })

  it('前に保存した、幅と高さの両方を持つものは、両方の大きさのまま開ける', async () => {
    const { source, placed } = await placeCard()
    placed.data = { ...placed.data, size: { width: 150, height: 75 } }
    await growDefinition(source)
    expect(getObjectSize(placed)).toEqual({ width: 150, height: 75 })
  })

  it.each([
    [0, { width: 100 }],
    [90, { height: 50 }],
    [180, { width: 100 }],
    [45, { width: 100, height: 50 }],
  ])(
    'グループの幅を変えると、中で%i度傾いた部品には、その部品にとっての向きを残す',
    async (angle, size) => {
      const { placed } = await placeCard()
      board.canvas.discardActiveObject()
      placed.set({ angle })
      const group = new fabric.Group([placed])
      recordInstanceResize(group, undefined, ['width'])
      expect(placed.data?.size).toEqual(size)
    }
  )
})

describe('元の部品に合わせる', () => {
  it('文字・色・大きさは元に戻し、位置・回転・不透明度・バリアントは残す', async () => {
    board.shape('card', { left: 0, top: 0, width: 100, height: 50 })
    board.text('text', 'もと', 10, 10)
    const definition = await board.create('card', 'text')
    await store().startComponentEdit(undefined, { isNewVariant: true })
    await store().finishComponentEdit()
    const placed = board.active()
    const { variantId } = placed.data!
    store().setInstanceOverride(board.key(definition), { fill: RED })
    store().setInstanceOverride(board.key(definition, 1), { text: 'ここだけ' })
    store().updateObjectProperty('width', 300)
    recordInstanceResize(placed, 2)
    placed.set({ angle: 30, opacity: 0.5 })
    const corner = placed.translateToOriginPoint(placed.getCenterPoint(), 'left', 'top')

    expect(runCommand('resetInstance')).toBe(true)
    await vi.waitFor(() => expect(placed.data?.size).toBeUndefined())
    expect(board.active()).toBe(placed)
    expect(getObjectSize(placed)).toEqual({ width: 100, height: 50 })
    expect(childrenOf(placed).map((o) => [o.fill, (o as fabric.IText).text])).toEqual([
      ['#ffffff', undefined],
      ['#000000', 'もと'],
    ])
    expect(placed.data).toMatchObject({ variantId, componentId: definition.id })
    expect(placed.data?.overrides).toBeUndefined()
    expect(placed.data?.styleScale).toBeUndefined()
    expect([placed.angle, placed.opacity]).toEqual([30, 0.5])
    const kept = placed.translateToOriginPoint(placed.getCenterPoint(), 'left', 'top')
    expect(kept.x).toBeCloseTo(corner.x)
    expect(kept.y).toBeCloseTo(corner.y)
  })

  it('変えた所があり、元の部品が残っているときだけ使える', async () => {
    const { definition } = await placeCard()
    expect(canRunCommand('resetInstance')).toBe(false)
    store().setInstanceOverride(board.key(definition), { fill: RED })
    expect(canRunCommand('resetInstance')).toBe(true)
    // 書きかけてやめたときのように、値を消したものは、変えた所に数えない
    store().setInstanceOverride(board.key(definition), { fill: undefined })
    expect(canRunCommand('resetInstance')).toBe(false)
    store().updateObjectProperty('width', 200)
    expect(canRunCommand('resetInstance')).toBe(true)
    store().removeComponent(definition.id)
    expect(canRunCommand('resetInstance')).toBe(false)
  })
})

describe('元の部品を直したときの、置いたもの', () => {
  it('まとめて選んでいても、選んだまま、位置を保って新しくなる', async () => {
    const { definition, placed } = await placeCard()
    const { left, top } = placed
    const other = board.shape('other', { left: 900, top: 0, width: 40, height: 40 })
    board.canvas.setActiveObject(
      new fabric.ActiveSelection([placed, other], { canvas: board.canvas })
    )
    const next = { ...definition, version: definition.version + 1 }
    useCanvasStore.setState({ components: [next] })
    await store().syncCanvasInstances()
    expect(placed.data?.componentVersion).toBe(next.version)
    expect(selectedObjectsOf(board.active())).toEqual([placed, other])
    expect(board.canvas.getObjects()).toContain(placed)
    board.canvas.discardActiveObject()
    expect([placed.left, placed.top]).toEqual([left, top])
  })

  it('グループを開いている間に直しても、グループの外にあったものは外のまま残る', async () => {
    const { definition, placed } = await placeCard()
    board.shape('a', { left: 0, top: 400, width: 50, height: 50 })
    board.shape('b', { left: 100, top: 400, width: 50, height: 50 })
    board.select('a', 'b')
    store().groupSelection()
    const group = board.active() as fabric.Group
    store().enterGroup(group)
    useCanvasStore.setState({
      components: [{ ...definition, version: definition.version + 1 }],
    })
    await store().syncCanvasInstances()
    expect(isInOpenGroup(board.canvas, placed)).toBe(false)
    store().exitGroup()
    expect(childrenOf(group)).toHaveLength(2)
    expect(board.canvas.getObjects()).toContain(placed)
  })
})
