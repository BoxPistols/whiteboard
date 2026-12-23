import { expect, it } from 'vitest'
import { normalizeTokensData } from '../tokens/normalizeTokens'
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
