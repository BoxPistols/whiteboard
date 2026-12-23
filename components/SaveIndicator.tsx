'use client'

import { ChevronDownIcon, XIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import IconButton from '@/components/ui/IconButton'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { LOAD_LABELS, PANEL_LABELS, SAVE_LABELS } from '@/lib/editor/labels'
import { getSaveError } from '@/lib/slices/pagesSlice'
import { useCanvasStore } from '@/lib/store'

interface FailureCardProps {
  label: { title: string; hint: string }
  onClose: () => void
}

function FailureCard({ label, onClose }: FailureCardProps) {
  return (
    <div
      role="alert"
      className={`pointer-events-auto flex w-full max-w-[26.25rem] items-start gap-2 rounded-lg py-2 pl-4 pr-2 ${FLOATING_CLASS}`}
    >
      <div className="min-w-0 flex-1 py-1 text-sm">
        <p className="font-semibold text-danger">{label.title}</p>
        <p>{label.hint}</p>
      </div>
      <IconButton label={PANEL_LABELS.close} hasTip={false} onClick={onClose}>
        <XIcon />
      </IconButton>
    </div>
  )
}

// 保存や読み込みの失敗を、閉じるまで知らせる。
// 保存の失敗は、閉じても、直るまで小さな印を残す（気付かないまま描き続けないように）
export default function SaveIndicator() {
  const saveError = useCanvasStore((s) => getSaveError(s.saveErrors))
  const isClosed = useCanvasStore((s) => s.isSaveErrorClosed)
  const setIsClosed = useCanvasStore((s) => s.setSaveErrorClosed)
  const loadNotice = useCanvasStore((s) => s.loadNotice)
  const setLoadNotice = useCanvasStore((s) => s.setLoadNotice)

  if (saveError && !isClosed) {
    return <FailureCard label={SAVE_LABELS[saveError]} onClose={() => setIsClosed(true)} />
  }
  return (
    <>
      {saveError && (
        <div className={`pointer-events-auto rounded-lg ${FLOATING_CLASS}`}>
          <Button
            variant="danger"
            aria-expanded={false}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setIsClosed(false)}
          >
            {SAVE_LABELS[saveError].mark}
            <ChevronDownIcon size={16} />
          </Button>
        </div>
      )}
      {loadNotice && (
        <FailureCard label={LOAD_LABELS[loadNotice]} onClose={() => setLoadNotice(null)} />
      )}
    </>
  )
}
