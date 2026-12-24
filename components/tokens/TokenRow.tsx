'use client'

import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { CheckIcon, EditIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import Popover from '@/components/ui/Popover'
import { keepBoardFocus } from '@/lib/dom/focus'
import { focusNeighbor } from '@/lib/dom/focusReturn'
import { getBoardTone } from '@/lib/editor/boardTone'
import { useCanvasStore } from '@/lib/store'
import {
  describeToken,
  TOKEN_LABELS,
  type BindableProp,
  type TokenUsageSpec,
} from '@/lib/tokens/tokenConstants'
import { splitTokenName } from '@/lib/tokens/tokenNames'
import { readTokenPlaces } from '@/lib/tokens/tokenPlaces'
import type { DesignToken } from '@/lib/tokens/tokenTypes'
import { formatTokenValue } from '@/lib/tokens/tokenValues'
import TokenEditor from './TokenEditor'
import TokenSample from './TokenSample'

// ふだんは隠し、行にマウスを重ねたとき・キーで移ったとき・指の端末で出す
const QUIET_CLASS =
  'opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100 aria-expanded:opacity-100 touch:opacity-100'

// 行なら編集ボタン、区画の見出しなら「＋」（当てる先の切り替えは除く）
const EDIT_OR_ADD_BUTTON = ':not([role=group]) > button:last-of-type'

// 開いている編集の小窓
interface Editing {
  // 開く元になったボタン
  anchor: HTMLElement
  // 作った直後は、名前をすぐ打てるようにする
  isNaming: boolean
}

interface TokenRowProps {
  token: DesignToken
  // 並んでいる区画の用途。「その他」には無い
  usage?: TokenUsageSpec
  // 押したときに当てる先。選んでいる要素に使えないときは null、何も選んでいないときは undefined
  target: BindableProp | null | undefined
  // 作った直後の1つ。すぐに編集の小窓を開き、合図を消す
  isNew: boolean
  onNewIdChange: (id: string | null) => void
}

// トークン1つの行。押すと選んでいる要素に当たり、もう一度押すと外れる。
// 何も選んでいないときは、押すと編集の小窓が開く
function TokenRow({ token, usage, target, isNew, onNewIdChange }: TokenRowProps) {
  const value = useCanvasStore((s) => token.values[getBoardTone(s)])
  const isApplied = useCanvasStore(
    (s) => !!target && s.selectedObjectProps?.tokenRefs?.[target] === token.id
  )
  // 同じ名前が並ぶときは分類の名前を、基本セットのものには用途を添える
  const place = useCanvasStore((s) => readTokenPlaces(s.tokensData).get(token.id))
  const detail = place ?? describeToken(token.name)
  const { bindObjectProperty, unbindObjectProperty, removeToken } = useCanvasStore.getState()
  const [editing, setEditing] = useState<Editing | null>(null)
  const editRef = useRef<HTMLButtonElement>(null)
  const returnRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const anchor = editRef.current
    if (!isNew || !anchor) return
    // キーで「＋」を押したときは、小窓を閉じた後に「＋」へ戻る（マウスでは、押してもフォーカスは移らない）
    const { activeElement } = document
    returnRef.current = activeElement instanceof HTMLButtonElement ? activeElement : null
    anchor.scrollIntoView?.({ block: 'nearest' })
    setEditing({ anchor, isNaming: true })
    // 残しておくと、作成を取り消してやり直したときに、また小窓が開く
    onNewIdChange(null)
  }, [isNew, onNewIdChange])

  // 毎回作り直すと、外側を押したときに名前の確定で描き直され、閉じる処理が呼ばれない
  const close = useCallback(() => {
    setEditing(null)
    returnRef.current?.focus({ preventScroll: true })
    returnRef.current = null
  }, [])
  const toggleEditor = (e: React.MouseEvent<HTMLElement>) => {
    if (editing) close()
    else setEditing({ anchor: e.currentTarget, isNaming: false })
  }
  const press = (e: React.MouseEvent<HTMLElement>) => {
    if (target === undefined) toggleEditor(e)
    else if (target && isApplied) unbindObjectProperty(target)
    else if (target) bindObjectProperty(target, token.id)
  }
  const remove = (e: React.MouseEvent<HTMLElement>) => {
    // キーで押したときの detail は 0
    if (e.detail === 0) focusNeighbor(editRef.current?.parentElement, EDIT_OR_ADD_BUTTON)
    close()
    removeToken(token.id)
  }

  const { prefix, rest } = splitTokenName(token.name)
  const isPrefixKnown = !!usage && prefix.toLowerCase() === `${usage.id}/`
  const editLabel = `${token.name}${TOKEN_LABELS.editSuffix}`
  return (
    <li
      className={`group/row flex h-7 items-center rounded touch:h-11 ${
        isApplied ? 'bg-accent/15' : 'hover:bg-hover'
      }`}
    >
      <button
        type="button"
        title={token.name}
        disabled={target === null}
        aria-pressed={target === undefined ? undefined : isApplied}
        aria-haspopup={target === undefined ? 'dialog' : undefined}
        aria-expanded={target === undefined ? !!editing : undefined}
        onMouseDown={keepBoardFocus}
        onClick={press}
        className="flex h-full min-w-0 flex-1 items-center gap-2 rounded pl-1.5 pr-1 text-left disabled:cursor-default disabled:opacity-45"
      >
        {usage && <TokenSample usage={usage.id} value={value} />}
        {/* 見出しで分かる先頭（color/ など）は省き、違いのある部分を見せる */}
        <span className="min-w-0 flex-auto truncate text-sm">
          {isPrefixKnown ? rest : token.name}
        </span>
        {detail && (
          // 幅が足りないときは、名前より先に縮める
          <span className="min-w-0 max-w-[40%] flex-shrink-[999] truncate text-xs text-sub">
            {detail}
          </span>
        )}
        {isApplied && <CheckIcon size={14} className="flex-shrink-0 text-accent-ink" />}
        <span className="flex-shrink-0 text-xs tabular-nums text-sub">
          {formatTokenValue(token.type, value)}
        </span>
      </button>
      <IconButton
        ref={editRef}
        label={editLabel}
        size="sm"
        tipSide="bottom"
        tipAlign="end"
        aria-haspopup="dialog"
        aria-expanded={!!editing}
        hasTip={!editing}
        onClick={toggleEditor}
        className={QUIET_CLASS}
      >
        <EditIcon size={14} />
      </IconButton>
      {editing && (
        <Popover
          label={editLabel}
          anchor={editing.anchor}
          align={editing.anchor === editRef.current ? 'end' : 'start'}
          onClose={close}
          className="w-64"
        >
          <TokenEditor token={token} usage={usage} isNaming={editing.isNaming} onRemove={remove} />
        </Popover>
      )}
    </li>
  )
}

// 数百個あっても、変わった行だけを描き直す
export default memo(TokenRow)
