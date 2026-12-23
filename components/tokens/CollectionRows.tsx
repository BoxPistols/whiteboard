'use client'

import { PlusIcon, TrashIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import MenuButton from '@/components/ui/MenuButton'
import { useCanvasStore } from '@/lib/store'
import { TOKEN_LABELS, TOKEN_USAGES, type TokenUsage } from '@/lib/tokens/tokenConstants'
import { getCollectionLabel } from '@/lib/tokens/tokenNames'
import type { DesignToken, TokenCollection, TokenMode } from '@/lib/tokens/tokenTypes'
import { focusNeighbor } from './focusNeighbor'
import NameInput from './NameInput'
import TokenTableRow from './TokenTableRow'

const USAGE_ITEMS = [TOKEN_USAGES.map(({ id, label }) => ({ id, label }))]

interface CollectionRowsProps {
  collection: TokenCollection
  tokens: DesignToken[]
  modes: TokenMode[]
  // 作った直後のコレクションかトークン
  newId: string | null
  onCreate: (id: string) => void
}

// コレクションの見出しと、その中のトークン
export default function CollectionRows({
  collection,
  tokens,
  modes,
  newId,
  onCreate,
}: CollectionRowsProps) {
  const { createToken, renameCollection, removeCollection } = useCanvasStore.getState()
  const { id } = collection
  const label = getCollectionLabel(collection)
  const remove = (e: React.MouseEvent<HTMLElement>) => {
    const isConfirmed =
      tokens.length === 0 || window.confirm(`「${label}」${TOKEN_LABELS.removeCollectionConfirm}`)
    if (!isConfirmed) return
    if (e.detail === 0) focusNeighbor(e.currentTarget.closest('[role=rowgroup]'), 'input')
    removeCollection(id)
  }

  return (
    <div role="rowgroup" aria-label={label} className="pt-3">
      <div role="row" className="flex items-center gap-1 pb-1">
        <div
          role="cell"
          aria-colspan={modes.length + 2}
          tabIndex={-1}
          className="flex min-w-0 flex-1 outline-none"
        >
          {/* 見出しに見せ、触れたときに書き換えられることが分かるようにする */}
          <NameInput
            label={TOKEN_LABELS.collectionName}
            value={label}
            isNaming={id === newId}
            onRename={(name) => renameCollection(id, name)}
            className="font-semibold [&:not(:hover):not(:focus)]:!border-transparent [&:not(:hover):not(:focus)]:!bg-transparent"
          />
        </div>
        <div role="cell" className="flex flex-shrink-0 items-center">
          <MenuButton
            label={TOKEN_LABELS.addToken}
            getGroups={() => USAGE_ITEMS}
            onSelect={(usage) => onCreate(createToken(usage as TokenUsage, { collectionId: id }))}
            align="end"
            tipAlign="end"
          >
            <PlusIcon size={16} />
          </MenuButton>
          <IconButton
            label={`${label}${TOKEN_LABELS.removeSuffix}`}
            tipAlign="end"
            onClick={remove}
            className="!text-sub"
          >
            <TrashIcon size={16} />
          </IconButton>
        </div>
      </div>
      {tokens.map((token) => (
        <TokenTableRow
          key={token.id}
          token={token}
          collectionName={collection.name}
          modes={modes}
          isNew={token.id === newId}
        />
      ))}
    </div>
  )
}
