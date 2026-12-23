'use client'

import { ComponentIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { useCanvasStore } from '@/lib/store'

interface CreateComponentButtonProps {
  onCreate: () => void
}

// 選んだ要素を部品にするボタン。すでに部品であるものを1つだけ選んでいるときは押せない
export default function CreateComponentButton({ onCreate }: CreateComponentButtonProps) {
  const canCreate = useCanvasStore(
    (s) =>
      !!s.selectedObjectProps &&
      !s.selectedObjectProps.componentId &&
      canRunCommand('createComponent')
  )
  return (
    <Button
      className="w-full"
      disabled={!canCreate}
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
