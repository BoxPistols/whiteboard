'use client'

import { getBoardTone } from '@/lib/editor/boardTone'
import { useCanvasStore } from '@/lib/store'
import { STARTER_TOKENS, TOKEN_USAGES } from '@/lib/tokens/tokenConstants'
import { usageOf } from '@/lib/tokens/tokenNames'
import TokenSample from './TokenSample'

// 基本セットに何が入っているかを、用途ごとに形で見せる
export default function StarterPreview() {
  const isDark = useCanvasStore((s) => getBoardTone(s) === 'dark')
  return (
    <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-2.5 py-1">
      {TOKEN_USAGES.map((usage) => (
        <div key={usage.id} className="flex gap-1.5">
          {STARTER_TOKENS.filter((token) => usageOf(token) === usage).map(
            ({ name, light, dark }) => (
              <TokenSample
                key={name}
                usage={usage.id}
                value={isDark && dark !== undefined ? dark : light}
              />
            )
          )}
        </div>
      ))}
    </div>
  )
}
