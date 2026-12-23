import { isModalOpen } from '../editor/modals'
import { findShortcutAction } from '../shortcuts'
import { useCanvasStore } from '../store'
import { runCommand } from './commands'

// 入力欄に打ちかけの文字が無いときの ⌘Z・⇧⌘Z を、ボードの取り消し・やり直しにする。行ったら true。
// draft は打ちかけの文字（まだ打っていなければ null）、original は打つ前の文字
export const undoFromField = (
  e: KeyboardEvent,
  draft: string | null,
  original: string
): boolean => {
  // ⌘ を使わないキーに変えてあるときは、文字の入力を妨げない
  if ((!e.metaKey && !e.ctrlKey) || isModalOpen()) return false
  const action = findShortcutAction(e, useCanvasStore.getState().shortcuts)
  if (action !== 'undo' && action !== 'redo') return false
  if (draft !== null) {
    // 打った文字のやり直しが先
    if (action === 'redo' || draft !== original) return false
    // 打った文字をすべて取り消したら、次の1回からボードへ進む。押し続けた勢いでは進まない
    if (e.repeat) return false
  }
  e.preventDefault()
  runCommand(action)
  return true
}
