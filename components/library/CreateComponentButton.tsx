'use client'

import { ComponentIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { useCanvasStore, type CanvasStore } from '@/lib/store'

interface CreateComponentButtonProps {
  onCreate: () => void
}

// 押せない理由。押せるときは undefined
const getBlockedReason = ({
  componentEdit,
  selectedObjectProps: props,
}: CanvasStore): string | undefined => {
  if (componentEdit) return COMPONENT_LABELS.createNeedsFinish
  if (props?.componentId && (props.count ?? 1) === 1) return COMPONENT_LABELS.alreadyComponent
  const canCreate = !!props && canRunCommand('createComponent')
  return canCreate ? undefined : COMPONENT_LABELS.createNeedsSelection
}

// 選んだ要素を部品にするボタン
export default function CreateComponentButton({ onCreate }: CreateComponentButtonProps) {
  const blockedReason = useCanvasStore(getBlockedReason)
  return (
    <Button
      className="w-full"
      disabled={!!blockedReason}
      title={blockedReason}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        if (runCommand('createComponent')) onCreate()
      }}
    >
      <ComponentIcon size={16} className="text-component" />
      {COMPONENT_LABELS.create}
    </Button>
  )
}
