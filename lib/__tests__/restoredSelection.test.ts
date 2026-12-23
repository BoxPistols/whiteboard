import { describe, expect, it } from 'vitest'
import type { Layer, NodeType } from '@/types'
import { pickRestoredSelection, type RestoredBoard } from '../editor/restoredSelection'

const layer = (id: string, options: Partial<Layer> = {}): Layer => ({
  id: `layer-${id}`,
  name: id,
  visible: true,
  locked: false,
  objectId: id,
  type: 'RECTANGLE',
  ...options,
})
const inside = (parent: string, id: string, options: Partial<Layer> = {}) =>
  layer(id, { parentId: `layer-${parent}`, ...options })
const container = (id: string, type: NodeType, options: Partial<Layer> = {}) =>
  layer(id, { type, ...options })
const group = (id: string) => container(id, 'GROUP')

const A = layer('a')
const B = layer('b')
const C = layer('c')
// 「g」の中に a と b がある
const GROUPED = [group('g'), inside('g', 'a'), inside('g', 'b'), C]

const pick = (board: Partial<RestoredBoard>) =>
  pickRestoredSelection({
    before: [A, B, C],
    after: [A, B, C],
    openGroupIds: [],
    changedIds: [],
    selectedIds: [],
    ...board,
  })

describe('取り消し・やり直しの後に選ぶもの', () => {
  it('変えた要素を、いま選んでいるものより先に選ぶ', () => {
    expect(pick({ changedIds: ['b'], selectedIds: ['a'] }).objectIds).toEqual(['b'])
  })

  it('変えた要素が無くなったら、いま選んでいるものを残す', () => {
    const board = { before: [layer('new'), A, B], after: [A, B], changedIds: ['new'] }
    expect(pick({ ...board, selectedIds: ['a'] }).objectIds).toEqual(['a'])
    expect(pick({ ...board, selectedIds: ['new'] }).objectIds).toEqual([])
  })

  it('消したものが戻ったら、それを選ぶ', () => {
    expect(pick({ before: [C], selectedIds: ['c'] }).objectIds).toEqual(['a', 'b'])
  })

  it('まとめたのを戻したら、元の要素を選ぶ', () => {
    const board = { before: GROUPED, changedIds: ['g'], selectedIds: ['g'] }
    expect(pick(board).objectIds).toEqual(['a', 'b'])
  })

  it('ほどいたのを戻したら、グループを選ぶ', () => {
    const board = { after: GROUPED, changedIds: ['a', 'b'], selectedIds: ['a', 'b'] }
    expect(pick(board)).toEqual({ objectIds: ['g'], openGroupIds: [] })
  })

  it('フレームと中身が一緒に戻ったら、フレームだけを選ぶ', () => {
    const after = [container('f', 'SECTION'), inside('f', 'a'), C]
    expect(pick({ before: [C], after }).objectIds).toEqual(['f'])
  })

  it('一覧のフォルダは、ボードに無いため選ばない', () => {
    const after = [container('folder', 'FRAME'), inside('folder', 'a'), C]
    expect(pick({ before: [C], after }).objectIds).toEqual(['a'])
  })

  it('隠したのを戻したときも、現れた要素を選ぶ', () => {
    const before = [layer('a', { visible: false }), B, C]
    expect(pick({ before }).objectIds).toEqual(['a'])
  })

  it('選べない要素（隠した・ロックした）は選ばない', () => {
    const after = [layer('a', { visible: false }), layer('b', { locked: true }), C]
    expect(pick({ after, changedIds: ['a', 'b'], selectedIds: ['a', 'b'] }).objectIds).toEqual([])
  })
})

describe('グループを開いているとき', () => {
  const open = { before: GROUPED, after: GROUPED, openGroupIds: ['g'] }

  it('中の要素を変えたのを戻したら、開き直してその要素を選ぶ', () => {
    expect(pick({ ...open, changedIds: ['a'] })).toEqual({ objectIds: ['a'], openGroupIds: ['g'] })
  })

  it('外の要素を変えたのを戻したら、開き直さない', () => {
    const board = { ...open, changedIds: ['c'], selectedIds: ['a'] }
    expect(pick(board)).toEqual({ objectIds: ['c'], openGroupIds: [] })
  })

  it('グループごと変えたのを戻したら、閉じてグループを選ぶ', () => {
    const board = { ...open, changedIds: ['g'], selectedIds: ['a'] }
    expect(pick(board)).toEqual({ objectIds: ['g'], openGroupIds: [] })
  })

  it('選ぶものが無ければ、開いたままにする', () => {
    expect(pick(open)).toEqual({ objectIds: [], openGroupIds: ['g'] })
  })

  it('グループが無くなったら、開き直さない', () => {
    const board = { before: GROUPED, openGroupIds: ['g'], changedIds: ['g'], selectedIds: ['a'] }
    expect(pick(board)).toEqual({ objectIds: ['a'], openGroupIds: [] })
  })

  it('入れ子のグループは、選ぶ要素が並ぶ深さまで開く', () => {
    const nested = [
      group('outer'),
      inside('outer', 'x'),
      inside('outer', 'inner', { type: 'GROUP' }),
      inside('inner', 'y'),
    ]
    const board = { before: nested, after: nested, openGroupIds: ['outer', 'inner'] }
    expect(pick({ ...board, changedIds: ['y'] }).openGroupIds).toEqual(['outer', 'inner'])
    expect(pick({ ...board, changedIds: ['x'] }).openGroupIds).toEqual(['outer'])
    expect(pick({ ...board, changedIds: ['x', 'y'] })).toEqual({
      objectIds: ['x', 'inner'],
      openGroupIds: ['outer'],
    })
  })

  it('閉じた後のグループの中を戻したら、そのグループを選ぶ', () => {
    const board = { ...open, openGroupIds: [], changedIds: ['a'], selectedIds: ['c'] }
    expect(pick(board)).toEqual({ objectIds: ['g'], openGroupIds: [] })
  })
})

describe('部品の編集中', () => {
  it('編集していない要素は選ばない', () => {
    const board = { before: [B, C], changedIds: ['c'], selectedIds: ['b'], outsideIds: ['c'] }
    expect(pick(board).objectIds).toEqual(['a'])
  })
})
