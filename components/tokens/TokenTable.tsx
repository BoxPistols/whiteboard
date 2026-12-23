'use client'

import type { CSSProperties } from 'react'
import { quote } from '@/lib/editor/labels'
import { TrashIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { useCanvasStore } from '@/lib/store'
import { MODE_LABELS, TOKEN_LABELS } from '@/lib/tokens/tokenConstants'
import { getModeLabel } from '@/lib/tokens/tokenNames'
import type { TokenMode } from '@/lib/tokens/tokenTypes'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'
import CollectionRows from './CollectionRows'
import ModeLabel from './ModeLabel'

// 名前・種類・モードごとの値・削除
const columnsOf = (modes: TokenMode[]): string =>
  `minmax(0,1.4fr) 6.5rem repeat(${modes.length},minmax(6.5rem,1fr)) auto`

interface TokenTableProps {
  newId: string | null
  onCreate: (id: string) => void
}

// すべてのトークンの表。コレクションごとに見出しを付けて並べる
export default function TokenTable({ newId, onCreate }: TokenTableProps) {
  const { modes, collections, tokens } = useCanvasStore((s) => withoutRemoved(s.tokensData))
  const { removeMode } = useCanvasStore.getState()
  // ライトとダークは画面の明暗に使うため消せない。読み込みで増えたものだけを消せる
  const isExtra = ({ id }: TokenMode) => !(id in MODE_LABELS)
  const deleteMode = (mode: TokenMode) => {
    if (window.confirm(`${quote(getModeLabel(mode))}${TOKEN_LABELS.removeModeConfirm}`))
      removeMode(mode.id)
  }

  return (
    <div
      role="table"
      aria-label={TOKEN_LABELS.panelTitle}
      style={{ '--token-columns': columnsOf(modes) } as CSSProperties}
    >
      {/* 画面の余白（p-4）の分だけ引き上げ、行が見出しの上にはみ出さないようにする */}
      <div
        role="row"
        className={`sticky -top-4 z-10 -mx-4 -mt-4 items-center gap-2 border-b border-line bg-panel px-4 py-1 text-xs text-sub md:grid md:min-h-9 md:grid-cols-[var(--token-columns)] ${
          modes.some(isExtra) ? 'flex flex-wrap' : 'hidden'
        }`}
      >
        <span role="columnheader" className="hidden md:block">
          {TOKEN_LABELS.name}
        </span>
        <span role="columnheader" className="hidden md:block">
          {TOKEN_LABELS.type}
        </span>
        {modes.map((mode) => (
          <span
            key={mode.id}
            role="columnheader"
            className={`min-w-0 items-center gap-1 md:flex ${isExtra(mode) ? 'flex' : 'hidden'}`}
          >
            <ModeLabel mode={mode} />
            {isExtra(mode) && (
              <IconButton
                label={`${getModeLabel(mode)}${TOKEN_LABELS.removeSuffix}`}
                size="sm"
                tipSide="bottom"
                onClick={() => deleteMode(mode)}
                color="sub"
              >
                <TrashIcon size={14} />
              </IconButton>
            )}
          </span>
        ))}
        {/* 削除ボタンの列と幅をそろえる */}
        <span
          role="columnheader"
          aria-label={TOKEN_LABELS.remove}
          className="hidden w-8 touch:w-11 md:block"
        />
      </div>
      {collections.map((collection) => (
        <CollectionRows
          key={collection.id}
          collection={collection}
          tokens={tokens.filter((t) => t.collectionId === collection.id)}
          modes={modes}
          newId={newId}
          onCreate={onCreate}
        />
      ))}
    </div>
  )
}
