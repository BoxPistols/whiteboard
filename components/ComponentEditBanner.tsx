'use client'

import { useRef } from 'react'
import Button from '@/components/ui/Button'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { useComponentEditStart } from '@/hooks/useComponentEditStart'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { useCanvasStore } from '@/lib/store'
import { ComponentIcon } from './icons'

interface QuotedNameProps {
  name: string
  // かぎかっこに続ける言葉
  suffix: string
}

// 長い名前は名前だけを省き、どこまでが名前かと、何をしているところかは残す
function QuotedName({ name, suffix }: QuotedNameProps) {
  return (
    <span className="flex min-w-0 max-w-full">
      {COMPONENT_LABELS.quoteStart}
      <span className="truncate font-medium">{name}</span>
      <span className="flex-shrink-0">
        {COMPONENT_LABELS.quoteEnd}
        {suffix}
      </span>
    </span>
  )
}

// 部品を編集している間、ボードの上に出す案内。完了ややめるは、ここから行う
export default function ComponentEditBanner() {
  const session = useCanvasStore((s) => s.componentEdit)
  const isBusy = useCanvasStore((s) => s.isComponentEditBusy)
  const definition = useCanvasStore((s) =>
    s.components.find((c) => c.id === s.componentEdit?.componentId)
  )
  const finish = useCanvasStore((s) => s.finishComponentEdit)
  const cancel = useCanvasStore((s) => s.cancelComponentEdit)
  const actionsRef = useRef<HTMLDivElement>(null)
  useComponentEditStart(actionsRef)
  if (!session) return null

  const variantName =
    session.newVariantName ?? definition?.variants?.find((v) => v.id === session.variantId)?.name
  return (
    <div
      role="status"
      data-overlay="top"
      className={`absolute left-1/2 top-14 z-20 flex w-max max-w-[min(calc(100%-16px),40rem)] -translate-x-1/2 items-center gap-3 rounded-lg py-1.5 pl-3 pr-1.5 touch:top-[4.5rem] ${FLOATING_CLASS}`}
    >
      <ComponentIcon size={18} className="flex-shrink-0 text-component" />
      <p className="flex min-w-0 flex-wrap text-sm" title={COMPONENT_LABELS.editingHint}>
        <QuotedName
          name={definition?.name ?? ''}
          suffix={variantName ? COMPONENT_LABELS.variantOf : COMPONENT_LABELS.editing}
        />
        {variantName && <QuotedName name={variantName} suffix={COMPONENT_LABELS.editing} />}
      </p>
      <div ref={actionsRef} className="flex flex-shrink-0 gap-1">
        <Button variant="ghost" disabled={isBusy} onClick={() => void cancel()}>
          {COMPONENT_LABELS.cancel}
        </Button>
        <Button variant="primary" disabled={isBusy} onClick={() => void finish()}>
          {COMPONENT_LABELS.done}
        </Button>
      </div>
    </div>
  )
}
