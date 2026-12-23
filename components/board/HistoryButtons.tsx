'use client'

import { RedoIcon, UndoIcon } from '@/components/icons'
import { useCanvasStore } from '@/lib/store'
import CommandButton from './CommandButton'

// 元に戻す・やり直す
export default function HistoryButtons() {
  // 履歴が変わるたびに、押せるかどうかを決め直す
  const canUndo = useCanvasStore((s) => s.canUndo())
  const canRedo = useCanvasStore((s) => s.canRedo())
  return (
    <div className="flex items-center">
      <CommandButton id="undo" Icon={UndoIcon} isDisabled={!canUndo} />
      <CommandButton id="redo" Icon={RedoIcon} isDisabled={!canRedo} tipAlign="end" />
    </div>
  )
}
