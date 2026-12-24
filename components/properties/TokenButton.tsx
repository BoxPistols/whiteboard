'use client'

import { useEffect, useRef } from 'react'
import { TokenIcon } from '@/components/icons'
import type { MenuItem } from '@/components/ui/Menu'
import MenuButton from '@/components/ui/MenuButton'
import NameInput from '@/components/tokens/NameInput'
import { useRenaming } from '@/hooks/useRenaming'
import { focusMenuButton } from '@/lib/dom/focusReturn'
import { getBoardTone } from '@/lib/editor/boardTone'
import { EDITOR_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import {
  BINDABLE_PROP_LABELS,
  describeToken,
  PROP_ALLOWED_TYPES,
  TOKEN_LABELS,
  type BindableProp,
} from '@/lib/tokens/tokenConstants'
import { resolveToken } from '@/lib/tokens/tokenResolver'
import { readTokenPlaces } from '@/lib/tokens/tokenPlaces'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'

const SAVE_ID = 'save'
const UNBIND_ID = 'unbind'

interface TokenButtonProps {
  prop: BindableProp
}

// 結び付いていない間は、区画にマウスを重ねたときだけ出す（指で操作する端末では、いつも出す）
const QUIET_CLASS =
  'opacity-0 focus-visible:opacity-100 group-hover/section:opacity-100 aria-expanded:opacity-100 touch:opacity-100'

// 値をトークンに結び付けるボタン。結び付いているときは、トークンの名前を見せる
export default function TokenButton({ prop }: TokenButtonProps) {
  const tokenId = useCanvasStore((s) => s.selectedObjectProps?.tokenRefs?.[prop])
  const token = useCanvasStore((s) =>
    withoutRemoved(s.tokensData).tokens.find((t) => t.id === tokenId)
  )
  const isMissing = !!tokenId && !token
  const ref = useRef<HTMLDivElement>(null)
  // 作った直後のトークンは、後で見分けられるよう、その場で名前を付けられるようにする
  const { renamingId, startRenaming, endRenaming } = useRenaming(() => focusMenuButton(ref.current))
  const isNaming = !!token && token.id === renamingId
  // 残しておくと、作成を取り消してやり直したときに、名前の欄がまた開く
  useEffect(() => {
    if (!isNaming) endRenaming()
  }, [isNaming, endRenaming])

  if (isNaming) {
    return (
      <div ref={ref} className="w-[8.75rem] flex-shrink">
        <NameInput
          label={TOKEN_LABELS.name}
          value={token.name}
          isNaming
          onRename={(name) => {
            useCanvasStore.getState().updateToken(token.id, { name })
            endRenaming()
          }}
          onCancel={endRenaming}
          className="!h-7 !px-1.5 !text-xs"
        />
      </div>
    )
  }

  const getGroups = (): MenuItem[][] => {
    const state = useCanvasStore.getState()
    const { tokensData } = state
    const tone = getBoardTone(state)
    const places = readTokenPlaces(tokensData)
    const candidates = withoutRemoved(tokensData)
      .tokens.filter((t) => PROP_ALLOWED_TYPES[prop].includes(t.type))
      .map((t) => ({
        id: t.id,
        label: t.name,
        detail: places.get(t.id) ?? describeToken(t.name),
        isChecked: t.id === tokenId,
        color: t.type === 'color' ? String(resolveToken(tokensData, t.id, tone)) : undefined,
      }))
    const action = tokenId
      ? { id: UNBIND_ID, label: TOKEN_LABELS.unbind }
      : { id: SAVE_ID, label: TOKEN_LABELS.saveCurrent }
    return [candidates, [action]].filter((items) => items.length > 0)
  }
  const select = (id: string) => {
    const { bindObjectProperty, unbindObjectProperty, createTokenFromSelection } =
      useCanvasStore.getState()
    if (id === SAVE_ID) {
      const created = createTokenFromSelection(prop)
      if (created) startRenaming(created)
    } else if (id === UNBIND_ID) unbindObjectProperty(prop)
    else bindObjectProperty(prop, id)
  }

  return (
    <div ref={ref} className="contents">
      <MenuButton
        label={isMissing ? TOKEN_LABELS.missingToken : TOKEN_LABELS.bindToToken}
        value={[BINDABLE_PROP_LABELS[prop], ...(token ? [token.name] : [])].join(
          EDITOR_LABELS.separator
        )}
        getGroups={getGroups}
        note={isMissing ? TOKEN_LABELS.missingToken : undefined}
        onSelect={select}
        align="end"
        size="sm"
        tipAlign="end"
        color={token ? 'accent' : isMissing ? 'danger' : 'sub'}
        className={`max-w-[8.75rem] !flex-shrink gap-1 ${
          token ? 'bg-accent/15 px-1.5' : isMissing ? '' : QUIET_CLASS
        }`}
      >
        <TokenIcon size={16} className="flex-shrink-0" />
        {token && <span className="truncate text-xs">{token.name}</span>}
      </MenuButton>
    </div>
  )
}
