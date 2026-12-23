import { useEffect, useRef, useState, type RefObject } from 'react'
import { focusMenuButton, isKeyboardFocus } from './keyboardFocus'

// その場で名前を変えているものの id。キーだけで始めたときは、終えた後に、
// ref の中のメニューのボタンへフォーカスを戻す
export const useRenamingId = (ref: RefObject<HTMLElement>) => {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const isByKeyboard = useRef(false)

  useEffect(() => {
    if (renamingId || !isByKeyboard.current) return
    isByKeyboard.current = false
    focusMenuButton(ref.current)
  }, [renamingId, ref])

  return {
    renamingId,
    startRenaming: (id: string) => {
      isByKeyboard.current = isKeyboardFocus()
      setRenamingId(id)
    },
    endRenaming: () => setRenamingId(null),
  }
}
