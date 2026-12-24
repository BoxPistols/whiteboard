'use client'

import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { PlusIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import PanelSection from '@/components/ui/PanelSection'
import { useCanvasStore } from '@/lib/store'
import { canUseToken } from '@/lib/tokens/canUseToken'
import {
  SIZE_PROPS,
  TOKEN_LABELS,
  type BindableProp,
  type TokenUsageSpec,
} from '@/lib/tokens/tokenConstants'
import type { DesignToken } from '@/lib/tokens/tokenTypes'
import TargetSwitch from './TargetSwitch'
import TokenRow from './TokenRow'

interface TokenSectionProps {
  // 指定が無ければ、用途の分からないトークンの区画（その他）
  usage?: TokenUsageSpec
  tokens: DesignToken[]
  newId: string | null
  onNewIdChange: (id: string | null) => void
}

// 同じ用途のトークンの区画。見出しの右で、当てる先を選び、新しく作る
export default function TokenSection({ usage, tokens, newId, onNewIdChange }: TokenSectionProps) {
  const options = usage?.props ?? SIZE_PROPS
  const hasSelection = useCanvasStore((s) => !!s.selectedObjectProps)
  // 要素を動かしている間は選択の値が変わり続けるため、使える項目だけを見る
  const available = useCanvasStore(
    useShallow((s) => options.filter((prop) => canUseToken(s.selectedObjectProps, prop)))
  )
  const { createToken, createTokenFromSelection } = useCanvasStore.getState()
  const [chosen, setChosen] = useState<BindableProp>(options[0])

  // 選んだ要素に無い項目のままなら、ある項目へ移す
  const target = available.includes(chosen) ? chosen : (available[0] ?? null)

  const add = () => {
    if (usage) onNewIdChange((target && createTokenFromSelection(target)) ?? createToken(usage.id))
  }

  return (
    <PanelSection
      title={usage?.label ?? TOKEN_LABELS.others}
      action={
        <div className="flex items-center gap-0.5">
          {target && options.length > 1 && (
            <TargetSwitch
              options={options}
              value={target}
              onChange={setChosen}
              available={available}
            />
          )}
          {usage && (
            <IconButton
              label={target ? TOKEN_LABELS.createFromSelection : TOKEN_LABELS.addToken}
              value={usage.label}
              size="sm"
              tipSide="bottom"
              tipAlign="end"
              onClick={add}
            >
              <PlusIcon size={16} />
            </IconButton>
          )}
        </div>
      }
    >
      {tokens.length > 0 && (
        <ul className="-mx-1.5 space-y-px">
          {tokens.map((token) => (
            <TokenRow
              key={token.id}
              token={token}
              usage={usage}
              target={hasSelection ? target : undefined}
              isNew={token.id === newId}
              onNewIdChange={onNewIdChange}
            />
          ))}
        </ul>
      )}
    </PanelSection>
  )
}
