'use client'

import { memo } from 'react'
import { TrashIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { INPUT_CLASS } from '@/components/ui/styles'
import { useCanvasStore } from '@/lib/store'
import {
  TOKEN_LABELS,
  TOKEN_TYPE_DEFAULT_VALUE,
  TOKEN_TYPE_LABELS,
} from '@/lib/tokens/tokenConstants'
import { getModeLabel, usageOf } from '@/lib/tokens/tokenNames'
import type { DesignToken, TokenMode, TokenType } from '@/lib/tokens/tokenTypes'
import { focusNeighbor } from './focusNeighbor'
import ModeLabel from './ModeLabel'
import NameInput from './NameInput'
import TokenValueInput from './TokenValueInput'

const TYPES = Object.keys(TOKEN_TYPE_LABELS) as TokenType[]

interface TokenTableRowProps {
  token: DesignToken
  collectionName: string
  modes: TokenMode[]
  // 作った直後の1つ。名前をすぐ打てるようにする
  isNew: boolean
}

// 一覧の1行。狭い画面では、値を2段目に置く
function TokenTableRow({ token, collectionName, modes, isNew }: TokenTableRowProps) {
  const { updateToken, removeToken } = useCanvasStore.getState()
  const { id, name, type, values } = token
  const usage = usageOf(token, collectionName)

  const changeType = (next: TokenType) => {
    // 大きさと数値の間では、いまの値をそのまま使える
    if (type !== 'color' && next !== 'color') return updateToken(id, { type: next })
    const value =
      usageOf({ name, type: next }, collectionName)?.initialValue ?? TOKEN_TYPE_DEFAULT_VALUE[next]
    updateToken(id, { type: next, values: Object.fromEntries(modes.map((m) => [m.id, value])) })
  }
  const remove = (e: React.MouseEvent<HTMLElement>) => {
    // キーで押したときの detail は 0。押し続けても次々に消えないよう、名前の欄へ移す
    if (e.detail === 0) focusNeighbor(e.currentTarget.closest('[role=row]'), 'input')
    removeToken(id)
  }

  return (
    <div
      role="row"
      className="grid grid-cols-[minmax(0,1fr)_6.5rem_auto] items-center gap-x-2 gap-y-1.5 py-1.5 md:grid-cols-[var(--token-columns)] md:py-0.5"
    >
      <div role="cell" tabIndex={-1} className="flex min-w-0 outline-none">
        <NameInput
          label={TOKEN_LABELS.name}
          value={name}
          isNaming={isNew}
          onRename={(next) => updateToken(id, { name: next })}
        />
      </div>
      <div role="cell">
        <select
          aria-label={TOKEN_LABELS.type}
          value={type}
          onChange={(e) => changeType(e.target.value as TokenType)}
          className={INPUT_CLASS}
        >
          {TYPES.map((option) => (
            <option key={option} value={option}>
              {TOKEN_TYPE_LABELS[option]}
            </option>
          ))}
        </select>
      </div>
      <div className="order-last col-span-full flex flex-wrap gap-2 md:contents">
        {modes.map((mode) => (
          <div
            key={mode.id}
            role="cell"
            tabIndex={-1}
            className="flex min-w-[calc(50%-0.25rem)] flex-1 items-center gap-1.5 outline-none md:min-w-0"
          >
            <span className="flex-shrink-0 md:hidden">
              <ModeLabel mode={mode} isCompact />
            </span>
            <div className="min-w-0 flex-1">
              <TokenValueInput
                label={`${name} ${getModeLabel(mode)}`}
                type={type}
                usage={usage}
                value={values[mode.id]}
                onChange={(value) => updateToken(id, { values: { ...values, [mode.id]: value } })}
              />
            </div>
          </div>
        ))}
      </div>
      <div role="cell">
        <IconButton
          label={`${name}${TOKEN_LABELS.removeSuffix}`}
          tipAlign="end"
          onClick={remove}
          className="!text-sub"
        >
          <TrashIcon size={16} />
        </IconButton>
      </div>
    </div>
  )
}

// 数百個あっても、変わった行だけを描き直す
export default memo(TokenTableRow)
