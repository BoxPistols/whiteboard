'use client'

import { useMemo, useState } from 'react'
import Button from '@/components/ui/Button'
import { runAndFocusResult } from '@/lib/dom/focusReturn'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'
import { canUseToken } from '@/lib/tokens/canUseToken'
import { BINDABLE_PROPS, TOKEN_LABELS, TOKEN_USAGES } from '@/lib/tokens/tokenConstants'
import { usageOf } from '@/lib/tokens/tokenNames'
import type { DesignToken, TokensData } from '@/lib/tokens/tokenTypes'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'
import StarterPreview from './tokens/StarterPreview'
import TokenSection from './tokens/TokenSection'

const PANEL = '[role="tabpanel"]'

// トークンを、用途ごとの区画に分ける
const groupByUsage = ({ tokens, collections }: TokensData) => {
  const names = new Map(collections.map(({ id, name }) => [id, name]))
  return [...TOKEN_USAGES, undefined].map((usage) => ({
    usage,
    tokens: tokens.filter((t) => usageOf(t, names.get(t.collectionId)) === usage),
  }))
}

// 行を押すと何が起きるか。選択が変わっても行の位置がずれないよう、いつも1行出す
const getHint = (selected: ObjectProperties | null, tokens: DesignToken[]): string => {
  if (!selected) return TOKEN_LABELS.selectHint
  const usable = BINDABLE_PROPS.filter((prop) => canUseToken(selected, prop))
  if (usable.length === 0) return TOKEN_LABELS.cannotApply
  // 使っていたトークンを消した後も、要素には参照が残る
  const ids = usable.map((prop) => selected.tokenRefs?.[prop])
  const isApplied = tokens.some(({ id }) => ids.includes(id))
  return isApplied ? TOKEN_LABELS.releaseHint : TOKEN_LABELS.applyHint
}

// 名前を付けた色や大きさを、選んでいる要素に当てるパネル。値はその場の小窓で変える
export default function TokensPanel() {
  const tokensData = useCanvasStore((s) => withoutRemoved(s.tokensData))
  const hint = useCanvasStore((s) =>
    getHint(s.selectedObjectProps, withoutRemoved(s.tokensData).tokens)
  )
  const { addStarterTokens, setShowTokenManager } = useCanvasStore.getState()
  const [newId, setNewId] = useState<string | null>(null)
  const sections = useMemo(() => groupByUsage(tokensData), [tokensData])
  const isEmpty = tokensData.tokens.length === 0

  const addStarter = (e: React.MouseEvent<HTMLElement>) =>
    runAndFocusResult(e.detail, e.currentTarget.closest<HTMLElement>(PANEL), addStarterTokens)

  const manageButton = (
    <Button onClick={() => setShowTokenManager(true)} className="w-full">
      {TOKEN_LABELS.manage}
    </Button>
  )

  if (isEmpty) {
    return (
      <div className="h-full space-y-2 overflow-y-auto overscroll-contain p-3">
        <p className="text-sm text-sub">{TOKEN_LABELS.empty}</p>
        <StarterPreview />
        <Button variant="primary" onClick={addStarter} className="w-full">
          {TOKEN_LABELS.addStarter}
        </Button>
        {manageButton}
      </div>
    )
  }
  return (
    <div className="h-full overflow-y-auto overscroll-contain">
      <p className="px-3 pt-3 text-sm text-sub">{hint}</p>
      {sections
        .filter(({ usage, tokens }) => usage || tokens.length > 0)
        .map(({ usage, tokens }) => (
          <TokenSection
            key={usage?.id ?? TOKEN_LABELS.others}
            usage={usage}
            tokens={tokens}
            newId={newId}
            onNewIdChange={setNewId}
          />
        ))}
      <div className="p-3">{manageButton}</div>
    </div>
  )
}
