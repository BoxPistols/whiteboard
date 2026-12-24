import { describe, expect, it } from 'vitest'
import {
  appendPages,
  mergeSavedPages,
  nextPageName,
  reorderPages,
  uniquePageName,
} from '../editor/pageList'
import type { Page } from '../storeHelpers'

const page = (id: string, name: string, canvasData: string | null = null): Page => ({
  id,
  name,
  canvasData,
  layers: [],
})

describe('ページの名前', () => {
  it('使われていない番号を付ける', () => {
    expect(nextPageName([page('a', 'ページ 1')])).toBe('ページ 2')
    expect(nextPageName([page('a', 'ページ 1'), page('b', 'ページ 3')])).toBe('ページ 4')
  })

  it('同じ名前があれば番号を足す', () => {
    const pages = [page('a', 'メモ'), page('b', 'メモ (2)')]
    expect(uniquePageName(pages, '下書き')).toBe('下書き')
    expect(uniquePageName(pages, 'メモ')).toBe('メモ (3)')
  })
})

describe('reorderPages', () => {
  const pages = ['a', 'b', 'c'].map((id) => page(id, id))
  const orderOf = (id: string, index: number) =>
    reorderPages(pages, id, index)
      .map((p) => p.id)
      .join('')

  it('指定した順番へ移し、端より先へは行かない', () => {
    expect(orderOf('a', 1)).toBe('bac')
    expect(orderOf('a', 9)).toBe('bca')
    expect(orderOf('c', -1)).toBe('cab')
  })

  it('動かないときや、無いページのときは、同じ配列のまま', () => {
    expect(reorderPages(pages, 'b', 1)).toBe(pages)
    expect(reorderPages(pages, 'a', -1)).toBe(pages)
    expect(reorderPages(pages, 'x', 0)).toBe(pages)
  })
})

describe('appendPages', () => {
  it('中身の違う同じページは、別のページとして残す', () => {
    const [first, second] = appendPages([page('a', '1', '前')], [page('a', '1', '後')])
    expect(first).toEqual(page('a', '1', '前'))
    expect(second).toMatchObject({ name: '1 (2)', canvasData: '後' })
    expect(second.id).not.toBe('a')
  })

  it('同じ中身や、何も描いていないページは増やさない', () => {
    const pages = [page('a', '1', 'A'), page('b', '2', 'B')]
    expect(appendPages(pages, [page('a', '1', 'A'), page('b', '2')])).toEqual(pages)
  })

  it('図が同じでも、メモが違えば残す', () => {
    const extra = { ...page('a', '1', 'A'), notes: 'メモ' }
    expect(appendPages([page('a', '1', 'A')], [extra])[1]).toMatchObject({ notes: 'メモ' })
    expect(appendPages([extra], [page('a', '1', 'A')])).toEqual([extra])
  })
})

describe('mergeSavedPages', () => {
  it('開いているページは手元の内容を残し、名前とほかのページは保存された方に合わせる', () => {
    const saved = [page('a', '新しい名前', '古い'), page('b', '2', '別のタブで変更')]
    expect(mergeSavedPages(saved, page('a', '1', '手元'))).toEqual([
      page('a', '新しい名前', '手元'),
      page('b', '2', '別のタブで変更'),
    ])
  })

  it('別のタブで消されたページを操作していたら、残す', () => {
    const open = page('a', '1', '手元')
    expect(mergeSavedPages([page('b', '2')], open)).toEqual([page('b', '2'), open])
  })
})
