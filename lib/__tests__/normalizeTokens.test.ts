import { expect, it } from 'vitest'
import { normalizeTokensData, readTokensData } from '../tokens/normalizeTokens'
import { createEmptyTokensData } from '../tokens/tokenConstants'
import { getModeLabel } from '../tokens/tokenNames'

it('モードの ID が、すべての値に備わる名前と同じでも、足りない値を写す', () => {
  const base = createEmptyTokensData()
  const { tokens } = normalizeTokensData({
    ...base,
    modes: [...base.modes, { id: 'constructor', name: '特別' }],
    tokens: [
      { id: 't', name: 'blue', type: 'color', collectionId: 'c', values: { light: '#0000ff' } },
    ],
  })
  expect(tokens[0].values.constructor).toBe('#0000ff')
  expect(getModeLabel({ id: 'constructor', name: '特別' })).toBe('特別')
})

it('色として使えない値のトークンは読み込まない', () => {
  const token = { name: 'blue', type: 'color', collectionId: 'c' }
  const data = readTokensData({
    ...createEmptyTokensData(),
    tokens: [
      { ...token, id: 'a', values: { light: '#0000ff', dark: 'url(http://leak.example/a.png)' } },
      { ...token, id: 'b', values: { light: '#0000ff', dark: 'rgba(0, 0, 0, 0.5)' } },
    ],
  })
  expect(data?.tokens.map(({ id }) => id)).toEqual(['b'])
})
