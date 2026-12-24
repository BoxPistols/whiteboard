import { describe, expect, it } from 'vitest'
import { mergeTokensData, replaceTokenRefs } from '../tokens/mergeTokens'
import { createEmptyTokensData } from '../tokens/tokenConstants'
import type { DesignToken, TokensData } from '../tokens/tokenTypes'
import { withoutRemoved } from '../tokens/visibleTokens'

const token = (id: string, name: string, light: string, patch: Partial<DesignToken> = {}) => ({
  id,
  name,
  collectionId: 'default',
  type: 'color' as const,
  values: { light, dark: light },
  ...patch,
})
const dataOf = (...tokens: DesignToken[]): TokensData => ({ ...createEmptyTokensData(), tokens })
const valuesOf = ({ tokens }: TokensData) =>
  tokens.map(({ id, name, values }) => [id, name, values.light])

describe('ほかのボードや、前に書き出した控えのトークンを加える', () => {
  it('同じトークンは、いまの値と名前を残し、無いものだけを足す', () => {
    const current = dataOf(token('a', 'color/new-name', '#111111'))
    const backup = dataOf(token('a', 'color/a', '#999999'), token('b', 'color/b', '#222222'))
    const { data, aliases, hasKeptValues } = mergeTokensData(current, backup)
    expect(valuesOf(data)).toEqual([
      ['a', 'color/new-name', '#111111'],
      ['b', 'color/b', '#222222'],
    ])
    expect([aliases.size, hasKeptValues]).toEqual([0, true])
  })

  it('値が同じ控えなら、値を残したとは知らせない', () => {
    const current = dataOf(token('a', 'color/new-name', '#111111'))
    const { hasKeptValues } = mergeTokensData(current, dataOf(token('a', 'color/a', '#111111')))
    expect(hasKeptValues).toBe(false)
  })

  it('いまのボードで消したトークンとコレクションは、消したままにする', () => {
    const current = dataOf(token('a', 'color/a', '#111111', { isRemoved: true }))
    current.collections = [{ ...current.collections[0], isRemoved: true }]
    const { data, hasKeptValues } = mergeTokensData(current, dataOf(token('a', 'color/a', '#222')))
    expect(withoutRemoved(data)).toMatchObject({ tokens: [], collections: [] })
    expect([data.tokens[0].values.light, hasKeptValues]).toEqual(['#111111', false])
  })

  it('消したコレクションに新しいトークンが入るときは、コレクションを一覧に戻す', () => {
    const current = dataOf()
    current.collections = [{ ...current.collections[0], isRemoved: true }]
    const { data } = mergeTokensData(current, dataOf(token('b', 'color/b', '#222222')))
    expect(withoutRemoved(data).collections).toHaveLength(1)
    expect(withoutRemoved(data).tokens).toHaveLength(1)
  })

  it('名前・種類・明暗の値がすべて同じなら増やさず、使っている要素を、いまのトークンに読み替える', () => {
    const current = dataOf(token('a', 'color/a', '#111111'), token('b', 'color/b', '#222222'))
    const other = dataOf(
      token('x', 'color/a', '#111111'),
      token('y', 'color/b', '#222222', { values: { light: '#222222', dark: '#eeeeee' } })
    )
    const { data, aliases } = mergeTokensData(current, other)
    expect(valuesOf(data)).toEqual([
      ['a', 'color/a', '#111111'],
      ['b', 'color/b', '#222222'],
      ['y', 'color/b-2', '#222222'],
    ])
    const node = {
      type: 'group',
      objects: [{ type: 'rect', data: { id: '1', tokenRefs: { fill: 'x', stroke: 'y' } } }],
    }
    expect(replaceTokenRefs(node, aliases).objects[0].data).toEqual({
      id: '1',
      tokenRefs: { fill: 'a', stroke: 'y' },
    })
  })

  it('同じ名前のコレクションは1つにまとめ、空のコレクションは増やさない', () => {
    const collection = (id: string, name: string) => ({ id, name, modeIds: [] })
    const current = dataOf(token('a', 'blue', '#111111', { collectionId: 'brand' }))
    current.collections.push(collection('brand', 'Brand'))
    const other = dataOf(
      token('x', 'blue', '#111111', { collectionId: 'other' }),
      token('y', 'red', '#222222', { collectionId: 'other' })
    )
    other.collections.push(collection('other', 'Brand'), collection('empty', 'Empty'))
    const { data } = mergeTokensData(current, other)
    expect(data.collections.map((c) => c.name)).toEqual(['Default', 'Brand'])
    expect(data.tokens.map((t) => [t.id, t.collectionId])).toEqual([
      ['a', 'brand'],
      ['y', 'brand'],
    ])
  })

  it('消した印の付いたトークンも、使っているページのために、印の付いたまま加える', () => {
    const removed = token('x', 'color/a', '#111111', { isRemoved: true })
    const { data, aliases } = mergeTokensData(
      dataOf(token('a', 'color/a', '#111111')),
      dataOf(removed)
    )
    expect(data.tokens.map((t) => [t.id, t.isRemoved])).toEqual([
      ['a', undefined],
      ['x', true],
    ])
    expect(aliases.size).toBe(0)
  })
})
