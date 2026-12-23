import { useEffect } from 'react'
import { runCommand } from '@/lib/commands/commands'
import { findShortcutAction } from '@/lib/shortcuts'
import { useCanvasStore } from '@/lib/store'

// 保存のキー。文字を書いている途中や、小窓を開いている間も受け取り、
// ブラウザの「ページを保存」を開かせない
export const useSaveShortcut = () => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // ⌘ を使わないキーに変えてあるときは、文字の入力を妨げないよう、ほかのキーと同じに扱う
      if (!e.metaKey && !e.ctrlKey) return
      if (findShortcutAction(e, useCanvasStore.getState().shortcuts) !== 'save') return
      e.preventDefault()
      if (!e.repeat) runCommand('save')
    }
    // キーの変更を待っている間は、そちらが先に受け取れるよう、window ではなく document で待つ
    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [])
}
