'use client'

import { useEffect, useRef, useState } from 'react'
import { useCommitOnOutsidePress } from '@/hooks/useCommitOnOutsidePress'

interface CommitTextInputProps {
  value: string
  onCommit: (value: string) => void
  onCancel?: () => void
  label: string
  autoFocus?: boolean
  multiline?: boolean
}

const INPUT_CLASS =
  'w-full min-w-0 px-2 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'

// 入力中は手元に保持し、フォーカスを外したとき（1行なら Enter でも）に確定するテキスト入力
export default function CommitTextInput({
  value,
  onCommit,
  onCancel,
  label,
  autoFocus,
  multiline,
}: CommitTextInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState(value)
  const cancelledRef = useRef(false)

  useEffect(() => setDraft(value), [value])

  const commit = () => {
    if (cancelledRef.current) return
    if (draft !== value) onCommit(draft)
    else onCancel?.()
  }
  useCommitOnOutsidePress(multiline ? areaRef : inputRef, commit)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    // 日本語変換を確定する Enter では入力を終えない
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && !multiline) e.currentTarget.blur()
    if (e.key === 'Escape') {
      cancelledRef.current = true
      setDraft(value)
      e.currentTarget.blur()
      cancelledRef.current = false
      onCancel?.()
    }
  }

  if (multiline) {
    return (
      <textarea
        ref={areaRef}
        className={`${INPUT_CLASS} resize-y`}
        rows={Math.min(4, draft.split('\n').length)}
        value={draft}
        aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={commit}
      />
    )
  }
  return (
    <input
      ref={inputRef}
      type="text"
      className={INPUT_CLASS}
      value={draft}
      aria-label={label}
      autoFocus={autoFocus}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={commit}
    />
  )
}
