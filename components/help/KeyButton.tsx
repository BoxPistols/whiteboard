import { keepBoardFocus } from '@/lib/dom/focus'
import { HELP_LABELS } from '@/lib/editor/labels'
import { getShortcutKeys } from '@/lib/shortcuts'
import type { ShortcutConfig } from '@/types'
import Keys from './Keys'

interface KeyButtonProps {
  shortcut: ShortcutConfig
  // 新しいキーを待っている間、キーの代わりに出す文
  message?: string
  // 押されたキーを、ほかの操作が使っていたか
  isRefused: boolean
  onStart: (id: string, button: HTMLElement) => void
}

// いまのキーを見せ、押すと変えられるボタン
export default function KeyButton({ shortcut, message, isRefused, onStart }: KeyButtonProps) {
  const { id, label, customKey } = shortcut
  const waitingClass = isRefused ? 'bg-danger/10 text-danger' : 'bg-accent/15 text-accent-ink'
  const keyClass = `hover:bg-hover ${customKey ? 'text-accent-ink' : 'text-ink'}`
  return (
    <button
      type="button"
      onMouseDown={keepBoardFocus}
      onClick={(e) => onStart(id, e.currentTarget)}
      // Enter を割り当てた後も押し続けていると、ボタンが押し直され、また待ち始めてしまう
      onKeyDown={(e) => {
        if (e.repeat && e.key === 'Enter') e.preventDefault()
      }}
      className={`-mr-1 flex h-7 min-w-7 flex-shrink-0 touch-manipulation items-center justify-end rounded px-1 text-xs touch:h-11 touch:min-w-11 ${
        message ? waitingClass : keyClass
      }`}
    >
      <span className="sr-only">{`${label}${HELP_LABELS.changeKey}`}</span>
      {message ?? <Keys names={getShortcutKeys(shortcut)} />}
    </button>
  )
}
