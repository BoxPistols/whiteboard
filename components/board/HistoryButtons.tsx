'use client'

import { RedoIcon, UndoIcon } from '@/components/icons'
import { useInputHistory } from '@/hooks/useInputHistory'
import { useCanvasStore } from '@/lib/store'
import CommandButton from './CommandButton'

// 元に戻す・やり直す
export default function HistoryButtons() {
  // 履歴が変わるたびに、押せるかどうかを決め直す。文字を書いている途中は、打った分も戻せる
  const input = useInputHistory()
  const canUndo = useCanvasStore((s) => s.canUndo()) || input.undo
  const canRedo = useCanvasStore((s) => s.canRedo()) || input.redo
  return (
    <div className="flex items-center">
      <CommandButton id="undo" Icon={UndoIcon} isDisabled={!canUndo} />
      <CommandButton id="redo" Icon={RedoIcon} isDisabled={!canRedo} tipAlign="end" />
    </div>
  )
}
