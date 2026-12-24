import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
import { canRunCommand, runCommand } from '../commands/commands'
import type { ComponentDefinition } from '../components/componentTypes'
import { applyProperty } from '../editor/applyProperty'
import { readSelectionProps, selectedObjectsOf } from '../editor/objectProps'
import { getSceneBox } from '../geometry/absolute'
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

const selectedIds = () => selectedObjectsOf(board.active()).map((o) => o.data?.id)
const placedBoxes = () => board.instances().map(getSceneBox)
const fills = () => board.instances().map((o) => childrenOf(o)[0].fill)

// 幅100・高さ50の四角の部品を作り、縦に3つ並べて、すべて選ぶ
const placeThree = async (): Promise<ComponentDefinition> => {
  board.shape('card', { left: 0, top: 0, width: 100, height: 50 })
  const definition = await board.create('card')
  for (const y of [125, 225]) await store().insertInstance(definition.id, { x: 50, y })
  board.select(...board.instances().map((o) => o.data!.id!))
  return definition
}

// 選んだ部品を編集して、四角を赤くする
const paintRed = async () => {
  await store().startComponentEdit()
  const { baselineIds } = store().componentEdit!
  const card = board.canvas.getObjects().find((o) => !baselineIds.includes(o.data!.id!))!
  applyProperty(card, 'fill', RED, 'light')
  return card
}

const OPERATIONS = ['editComponent', 'resetInstance', 'detachInstance']
const enabled = () => OPERATIONS.filter((id) => canRunCommand(id))

describe('同じ部品をまとめて選んだとき', () => {
  it('1つのときと同じ操作ができ、部品として読める', async () => {
    const definition = await placeThree()
    expect(enabled()).toEqual(['editComponent', 'detachInstance'])
    expect(readSelectionProps(board.active())).toMatchObject({
      kind: 'instance',
      count: 3,
      componentId: definition.id,
      mixed: [],
    })
  })

  it('ほかの要素や、違う部品が混じっていると、部品の操作は出さない', async () => {
    await placeThree()
    board.shape('other', { left: 300, top: 0, width: 40, height: 40 })
    const [first, second] = board.instances().map((o) => o.data!.id!)
    board.select(first, second, 'other')
    expect(enabled()).toEqual([])
    expect(readSelectionProps(board.active()).componentId).toBeUndefined()

    await board.create('other')
    board.select(first, board.active().data!.id!)
    expect(enabled()).toEqual([])
    expect(readSelectionProps(board.active())).toMatchObject({ kind: 'instance', count: 2 })
    expect(readSelectionProps(board.active()).componentId).toBeUndefined()
  })

  it('いちばん手前の1つを広げて編集し、終えたら、3つとも変わって、選び直されている', async () => {
    await placeThree()
    const ids = selectedIds()
    const boxes = placedBoxes()
    const front = board.instances()[2].data!.id
    await paintRed()
    expect(store().componentEdit?.instance.id).toBe(front)
    expect(board.instances()).toHaveLength(2)
    await store().finishComponentEdit()
    expect(fills()).toEqual([RED, RED, RED])
    expect(new Set(selectedIds())).toEqual(new Set(ids))
    board.canvas.discardActiveObject()
    expect(placedBoxes()).toEqual(boxes)
  })

  it('編集をやめても、選び直されている', async () => {
    await placeThree()
    const ids = selectedIds()
    await paintRed()
    await store().cancelComponentEdit()
    expect(fills()).not.toContain(RED)
    expect(new Set(selectedIds())).toEqual(new Set(ids))
  })

  it('見た目を足すと3つともそれになり、切り替えても、位置と選択を保って3つともそろう', async () => {
    const definition = await placeThree()
    const boxes = placedBoxes()
    await store().startComponentEdit(undefined, { isNewVariant: true })
    await store().finishComponentEdit()
    const [variant] = board.definition(definition.id).variants!
    const variants = () => board.instances().map((o) => o.data?.variantId)
    expect(variants()).toEqual([variant.id, variant.id, variant.id])
    expect(readSelectionProps(board.active())).toMatchObject({ variantId: variant.id, mixed: [] })

    await store().setInstanceVariant()
    expect(variants()).toEqual([undefined, undefined, undefined])
    expect(selectedObjectsOf(board.active())).toHaveLength(3)
    board.canvas.discardActiveObject()
    expect(placedBoxes()).toEqual(boxes)
  })

  it('見た目を足すのをやめると、どれも変わらない', async () => {
    await placeThree()
    await store().startComponentEdit(undefined, { isNewVariant: true })
    await store().cancelComponentEdit()
    expect(board.instances().map((o) => o.data?.variantId)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it('何も変えずに編集を終えても、取り消しは空振りしない', async () => {
    await placeThree()
    store().commitEdits()
    const { historyIndex } = store()
    await store().startComponentEdit()
    await store().cancelComponentEdit()
    store().commitEdits()
    expect(store().historyIndex).toBe(historyIndex)
  })

  it('元の部品に合わせると、変えていたものがすべて戻る', async () => {
    const definition = await placeThree()
    const ids = selectedIds() as string[]
    board.select(ids[0])
    store().updateObjectProperty('width', 200)
    board.select(ids[1])
    await store().setInstanceOverride(board.key(definition), { fill: RED })
    board.select(...ids)
    expect(enabled()).toEqual(OPERATIONS)
    expect(runCommand('resetInstance')).toBe(true)
    await vi.waitFor(() => expect(canRunCommand('resetInstance')).toBe(false))
    expect(fills()).not.toContain(RED)
    board.canvas.discardActiveObject()
    expect(placedBoxes().map(({ width }) => width)).toEqual([100, 100, 100])
  })

  it('切り離すと、3つともふつうの要素になり、選んだまま残る', async () => {
    await placeThree()
    const ids = selectedIds()
    store().detachInstance()
    expect(board.instances()).toEqual([])
    expect(new Set(selectedIds())).toEqual(new Set(ids))
  })
})

describe('元の部品が無いとき', () => {
  it('編集と「元の部品に合わせる」は使えず、切り離すことだけができる', async () => {
    const definition = await placeThree()
    await store().setInstanceOverride(board.key(definition), { fill: RED })
    store().removeComponent(definition.id)
    expect(enabled()).toEqual(['detachInstance'])
    board.select(selectedIds()[0]!)
    expect(enabled()).toEqual(['detachInstance'])
    expect(runCommand('editComponent')).toBe(false)
  })
})
