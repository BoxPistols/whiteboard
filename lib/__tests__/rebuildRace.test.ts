import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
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

// バリアントを1つ持つ部品を置き、標準の見た目で選んだ状態にする
const placeWithVariant = async () => {
  board.shape('card', { left: 0, top: 0, width: 100, height: 50 })
  board.shape('dot', { left: 0, top: 0, width: 10, height: 10 })
  const { id } = await board.create('card', 'dot')
  await store().startComponentEdit(undefined, { isNewVariant: true })
  await store().finishComponentEdit()
  await store().setInstanceVariant(undefined)
  const definition = board.definition(id)
  const placed = board.active()
  return { definition, placed, variantId: definition.variants![0].id }
}

// 写真の多い部品では、組み直しに時間がかかり、その間に次の操作が届く
describe('部品を組み直している間に、次の操作をしたとき', () => {
  it('バリアントを切り替えている間に色を変えても、両方が効く', async () => {
    const { definition, placed, variantId } = await placeWithVariant()
    const switching = store().setInstanceVariant(variantId)
    await store().setInstanceOverride(board.key(definition), { fill: RED })
    await switching
    expect(placed.data?.variantId).toBe(variantId)
    expect(childrenOf(placed)[0].fill).toBe(RED)
  })

  it('切り替えている間に「元の部品に合わせる」を押しても、両方が効く', async () => {
    const { definition, placed, variantId } = await placeWithVariant()
    await store().setInstanceOverride(board.key(definition), { fill: RED })
    await Promise.all([store().setInstanceVariant(variantId), store().resetInstance()])
    expect(placed.data?.variantId).toBe(variantId)
    expect(placed.data?.overrides).toBeUndefined()
    expect(childrenOf(placed)[0].fill).not.toBe(RED)
  })

  it('切り離したものは、部品に戻さない', async () => {
    const { placed, variantId } = await placeWithVariant()
    const switching = store().setInstanceVariant(variantId)
    store().detachInstance()
    await switching
    expect(placed.data?.componentId).toBeUndefined()
    expect(childrenOf(placed)).toHaveLength(2)
  })
})
