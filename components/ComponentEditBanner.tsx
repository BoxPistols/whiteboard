'use client'

import Button from '@/components/ui/Button'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { useCanvasStore } from '@/lib/store'
import { ComponentIcon } from './icons'

// 部品を編集している間、ボードの上に出す案内。完了ややめるは、ここから行う
export default function ComponentEditBanner() {
  const session = useCanvasStore((s) => s.componentEdit)
  const definition = useCanvasStore((s) =>
    s.components.find((c) => c.id === s.componentEdit?.componentId)
  )
  const finish = useCanvasStore((s) => s.finishComponentEdit)
  const cancel = useCanvasStore((s) => s.cancelComponentEdit)
  if (!session) return null

  const variantName =
    session.newVariantName ?? definition?.variants?.find((v) => v.id === session.variantId)?.name
  return (
    <div
      role="status"
      data-overlay="top"
      className={`absolute left-1/2 top-14 z-20 flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-3 rounded-lg py-1.5 pl-3 pr-1.5 touch:top-[72px] ${FLOATING_CLASS}`}
    >
      <ComponentIcon size={18} className="flex-shrink-0 text-component" />
      <p className="min-w-0 truncate text-sm" title={COMPONENT_LABELS.editingHint}>
        <span className="font-medium">
          {definition?.name}
          {variantName && ` / ${variantName}`}
        </span>
        {COMPONENT_LABELS.editing}
      </p>
      <div className="flex flex-shrink-0 gap-1">
        <Button variant="ghost" onClick={() => void cancel()}>
          {COMPONENT_LABELS.cancel}
        </Button>
        <Button variant="primary" onClick={() => void finish()}>
          {COMPONENT_LABELS.done}
        </Button>
      </div>
    </div>
  )
}
