import { useCallback, useEffect, useRef, useState } from 'react'
import { isKeyboardFocus } from '@/lib/dom/focusReturn'

// その場で名前を変えているものの id。キーで始めたときは、終えた後に focusBack で元の場所へ戻り、
// 続きから操作できるようにする
export const useRenaming = (focusBack: (id: string) => void) => {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  // 終えた後に戻る先。マウスや指で始めたときは、続けて押すキーをボードに効かせるため、戻らない
  const returnId = useRef<string | null>(null)

  useEffect(() => {
    const id = returnId.current
    if (renamingId || !id) return
    returnId.current = null
    focusBack(id)
  }, [renamingId, focusBack])

  const startRenaming = useCallback((id: string, isByKey = isKeyboardFocus()) => {
    returnId.current = isByKey ? id : null
    setRenamingId(id)
  }, [])
  const endRenaming = useCallback(() => setRenamingId(null), [])
  return { renamingId, startRenaming, endRenaming }
}
