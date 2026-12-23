'use client'

import { ChevronDownIcon, PlusIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import PopoverButton from '@/components/ui/PopoverButton'
import { PAGE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import PageRow from './PageRow'

interface PageListProps {
  onClose: () => void
}

function PageList({ onClose }: PageListProps) {
  const pages = useCanvasStore((s) => s.pages)
  const currentPageId = useCanvasStore((s) => s.currentPageId)
  const { addPage, setCurrentPage } = useCanvasStore.getState()

  const open = (id: string) => {
    setCurrentPage(id)
    onClose()
  }

  return (
    <>
      <ul className="max-h-[50dvh] touch-pan-y overflow-y-auto">
        {pages.map(({ id, name }) => (
          <PageRow
            key={id}
            id={id}
            name={name}
            isCurrent={id === currentPageId}
            isRemovable={pages.length > 1}
            onSelect={() => open(id)}
          />
        ))}
      </ul>
      <div className="mt-1 border-t border-line pt-1">
        <Button
          variant="ghost"
          onClick={() => open(addPage())}
          className="w-full !justify-start !px-2"
        >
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
      popoverClassName="w-64"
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
