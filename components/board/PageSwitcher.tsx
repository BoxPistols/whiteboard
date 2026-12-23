'use client'

import { useState } from 'react'
import { CheckIcon, ChevronDownIcon, EditIcon, PlusIcon, TrashIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import IconButton from '@/components/ui/IconButton'
import PopoverButton from '@/components/ui/PopoverButton'
import TextInput from '@/components/ui/TextInput'
import { keepBoardFocus } from '@/lib/dom/focus'
import { PAGE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

interface PageListProps {
  onClose: () => void
}

function PageList({ onClose }: PageListProps) {
  const pages = useCanvasStore((s) => s.pages)
  const currentPageId = useCanvasStore((s) => s.currentPageId)
  const { addPage, removePage, renamePage, setCurrentPage } = useCanvasStore.getState()
  const [renamingId, setRenamingId] = useState<string | null>(null)

  const handleAdd = () => {
    setCurrentPage(addPage())
    onClose()
  }
  const handleRemove = (id: string, name: string) => {
    if (window.confirm(`「${name}」${PAGE_LABELS.removeConfirm}`)) removePage(id)
  }

  return (
    <>
      <ul className="max-h-[50dvh] touch-pan-y overflow-y-auto">
        {pages.map(({ id, name }) => (
          <li
            key={id}
            className="group/page flex min-h-8 items-center gap-0.5 rounded hover:bg-hover touch:min-h-11"
          >
            {renamingId === id ? (
              <TextInput
                label={PAGE_LABELS.rename}
                value={name}
                isAutoFocus
                onCommit={(next) => {
                  renamePage(id, next)
                  setRenamingId(null)
                }}
                onCancel={() => setRenamingId(null)}
              />
            ) : (
              <>
                <button
                  type="button"
                  aria-current={id === currentPageId ? 'page' : undefined}
                  onMouseDown={keepBoardFocus}
                  onClick={() => {
                    setCurrentPage(id)
                    onClose()
                  }}
                  className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch rounded px-2 text-left text-sm"
                >
                  <span className="w-4 flex-shrink-0">
                    {id === currentPageId && <CheckIcon size={16} />}
                  </span>
                  <span className="truncate">{name}</span>
                </button>
                <span className="flex opacity-0 focus-within:opacity-100 group-hover/page:opacity-100 touch:opacity-100">
                  <IconButton
                    label={PAGE_LABELS.rename}
                    size="sm"
                    tipAlign="end"
                    onClick={() => setRenamingId(id)}
                  >
                    <EditIcon size={16} />
                  </IconButton>
                  {pages.length > 1 && (
                    <IconButton
                      label={PAGE_LABELS.remove}
                      size="sm"
                      tipAlign="end"
                      onClick={() => handleRemove(id, name)}
                    >
                      <TrashIcon size={16} />
                    </IconButton>
                  )}
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-1 border-t border-line pt-1">
        <Button variant="ghost" onClick={handleAdd} className="w-full !justify-start !px-2">
          <PlusIcon size={16} />
          {PAGE_LABELS.add}
        </Button>
      </div>
    </>
  )
}

// いまのページの名前。押すと、ページの切り替え・追加・名前の変更ができる
export default function PageSwitcher() {
  const name = useCanvasStore((s) => s.pages.find((p) => p.id === s.currentPageId)?.name ?? '')
  // 部品の編集中は、ほかのページへ移れない
  const isEditing = useCanvasStore((s) => !!s.componentEdit)
  return (
    <PopoverButton
      label={PAGE_LABELS.switcher}
      align="start"
      tipSide="bottom"
      isDisabled={isEditing}
      className="min-w-0 !flex-shrink gap-1 px-2 text-sm"
      popoverClassName="w-64"
      face={
        <>
          <span className="max-w-[140px] truncate">{name}</span>
          <ChevronDownIcon size={16} className="flex-shrink-0 text-sub" />
        </>
      }
    >
      {(close) => <PageList onClose={close} />}
    </PopoverButton>
  )
}
