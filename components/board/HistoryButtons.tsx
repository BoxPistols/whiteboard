'use client'

import { RedoIcon, UndoIcon } from '@/components/icons'
import { useHistorySteps } from '@/hooks/useHistorySteps'
import CommandButton from './CommandButton'

// 元に戻す・やり直す
export default function HistoryButtons() {
  const { undo, redo } = useHistorySteps()
  return (
    <div className="flex items-center">
      <CommandButton id="undo" Icon={UndoIcon} isUnavailable={!undo} />
      <CommandButton id="redo" Icon={RedoIcon} isUnavailable={!redo} tipAlign="end" />
    </div>
  )
}
