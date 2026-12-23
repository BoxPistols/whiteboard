import type { KeyboardEvent } from 'react'
import { focusBoard, getFocusables, isTypingTarget, moveFocusByKey } from './focus'

// role="toolbar" の中のキー操作（onKeyDown に渡す）。←→ で隣のボタンへ移り、Esc でボードへ戻る。
// 矢印で要素が動いたり、Esc で選択が外れたりしないよう、背後のボードには届けない
export const handleToolbarKeys = (e: KeyboardEvent<HTMLElement>): void => {
  // バーから開いた小窓のキーも、React の親をたどって届く
  if (!e.currentTarget.contains(e.target as Node)) return
  if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  if (e.key === 'Escape') focusBoard()
  else if (!moveFocusByKey(e, getFocusables(e.currentTarget), ['ArrowLeft', 'ArrowRight'])) return
  e.stopPropagation()
}
