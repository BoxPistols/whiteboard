'use client'

import { useRef } from 'react'
import { ChevronDownIcon, PlusIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import PopoverButton from '@/components/ui/PopoverButton'
import { usePageDrag } from '@/hooks/pages/usePageDrag'
import { usePageSelect } from '@/hooks/pages/usePageSelect'
import { PAGE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import PageRow, { type DropSide } from './PageRow'

interface PageListProps {
  onClose: () => void
}

function PageList({ onClose }: PageListProps) {
  const listRef = useRef<HTMLUListElement>(null)
  const pages = useCanvasStore((s) => s.pages)
  const currentPageId = useCanvasStore((s) => s.currentPageId)
  const { select, holdOpen } = usePageSelect(onClose)
  const { drag, handlePointerDown } = usePageDrag(listRef)

  const add = () => {
    const { addPage, setCurrentPage } = useCanvasStore.getState()
    setCurrentPage(addPage())
    onClose()
  }
  const dropMarkAt = (index: number): DropSide | null => {
    if (!drag || drag.index === null) return null
    if (drag.index === index) return 'above'
    return drag.index === pages.length && index === pages.length - 1 ? 'below' : null
  }

  return (
    <>
      <ul
        ref={listRef}
        onPointerDownCapture={holdOpen}
        onPointerDown={handlePointerDown}
        // 運んでいる間は、通り過ぎる行の見た目を変えない
        className={`max-h-[50dvh] touch-pan-y overflow-y-auto ${
          drag ? 'cursor-grabbing [&>li]:pointer-events-none' : ''
        }`}
      >
        {pages.map(({ id, name }, index) => (
          <PageRow
            key={id}
            id={id}
            name={name}
            isCurrent={id === currentPageId}
            index={index}
            isOnly={pages.length === 1}
            isDragged={drag?.id === id}
            drop={dropMarkAt(index)}
            onSelect={select}
          />
        ))}
      </ul>
      <div className="mt-1 border-t border-line pt-1">
        <Button variant="ghost" onClick={add} className="w-full !justify-start !px-2">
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
      value={name}
      align="start"
      tipSide="bottom"
      isDisabled={isEditing}
      className="min-w-0 !flex-shrink gap-1 px-2 text-sm"
      popoverClassName="w-64 touch:w-80"
      face={
        <>
          <span className="max-w-[8.75rem] truncate">{name}</span>
          <ChevronDownIcon size={16} className="flex-shrink-0 text-sub" />
        </>
      }
    >
      {(close) => <PageList onClose={close} />}
    </PopoverButton>
  )
}
