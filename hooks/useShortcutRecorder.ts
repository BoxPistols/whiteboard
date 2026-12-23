import { useCallback, useEffect, useRef, useState } from 'react'
import { findKeyOwner, shortcutFromEvent } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'
import { useDismiss } from './useDismiss'

interface Waiting {
  // 新しいキーを待っている操作
  id: string
  // 押されたキーを、もう使っている操作の名前
  usedBy?: string
}

// キーの変更。待っている間に押した組み合わせを、その操作の新しいキーにする
export const useShortcutRecorder = () => {
  const [waiting, setWaiting] = useState<Waiting | null>(null)
  const buttonRef = useRef<HTMLElement | null>(null)
  const id = waiting?.id
  const stop = useCallback(() => setWaiting(null), [])
  useDismiss(buttonRef, stop)

  // もう一度押しても待ち続ける（ダブルクリックで、始めてすぐやめたことにならないように）
  const start = (nextId: string, button: HTMLElement) => {
    buttonRef.current = button
    setWaiting({ id: nextId })
  }

  useEffect(() => {
    if (!id) return
    const handleKeyDown = (e: KeyboardEvent) => {
      // Tab はやめるだけにして、次の部品へ移る動きはそのまま行う
      if (e.key === 'Tab') {
        stop()
        return
      }
      // 待っている間のキーは、ボードにも画面を閉じる処理にも渡さない
      e.stopImmediatePropagation()
      if (e.isComposing) return
      e.preventDefault()
      // Enter で始めたときに押し続けても、そのまま新しいキーにならないようにする
      if (e.repeat) return
      if (e.key === 'Escape') {
        stop()
        return
      }
      const pressed = shortcutFromEvent(e)
      if (!pressed) return
      const { shortcuts, updateShortcut } = useCanvasStore.getState()
      const usedBy = findKeyOwner(e, shortcuts, id)
      if (usedBy) {
        setWaiting({ id, usedBy })
        return
      }
      updateShortcut(id, pressed.key, pressed.modifiers)
      stop()
    }
    // Firefox は、押したことを打ち消しても、Space を離したときにボタンを押すため、それだけを防ぐ。
    // ボードには伝える（伝えないと、画面を動かすために押していた Space が、押されたままになる）
    const handleKeyUp = (e: KeyboardEvent) => e.preventDefault()
    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('keyup', handleKeyUp, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('keyup', handleKeyUp, true)
    }
  }, [id, stop])

  return { waiting, start }
}
