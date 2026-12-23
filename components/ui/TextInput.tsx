'use client'

import { useEffect, useRef, useState } from 'react'
import { useCommitOnOutsidePress } from '@/hooks/useCommitOnOutsidePress'
import { undoFromField } from '@/lib/commands/fieldUndo'
import { isCommandPressed } from '@/lib/dom/platform'
import { INPUT_CLASS } from './styles'

interface TextInputProps {
  label: string
  value: string
  onCommit: (value: string) => void
  // 変えずに終えたとき、または Esc でやめたとき
  onCancel?: () => void
  placeholder?: string
  // 開いたらすぐ打てるようにする（名前の変更など）
  isAutoFocus?: boolean
  // 複数行。Enter は改行になり、⌘Enter（Ctrl+Enter）か、欄を離れたときに確定する
  isMultiline?: boolean
  className?: string
}

const MAX_ROWS = 4

// 文字の入力欄。打っている途中は手元に置き、Enter（複数行では ⌘Enter）か、
// 欄を離れたときに確定する
export default function TextInput({
  label,
  value,
  onCommit,
  onCancel,
  placeholder,
  isAutoFocus,
  isMultiline,
  className = '',
}: TextInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const isCancelled = useRef(false)
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? value

  // ページの切り替えなどで外から値が変わったら、打ちかけの文字は捨てる
  useEffect(() => setDraft(null), [value])

  useEffect(() => {
    if (!isAutoFocus) return
    const element = inputRef.current ?? areaRef.current
    element?.focus()
    element?.select()
  }, [isAutoFocus])

  const commit = () => {
    if (isCancelled.current) return
    // 受け付けられなかった文字が、欄に残らないようにする
    setDraft(null)
    if (text !== value) onCommit(text)
    else onCancel?.()
  }
  useCommitOnOutsidePress(isMultiline ? areaRef : inputRef, commit)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    // 日本語の変換を確定する Enter では、入力を終えない
    if (e.nativeEvent.isComposing) return
    if (undoFromField(e.nativeEvent, draft, value)) setDraft(null)
    if (e.key === 'Enter' && (!isMultiline || isCommandPressed(e.nativeEvent))) {
      e.preventDefault()
      // 欄を離れると確定する。ボードの文字を書いている途中なら、キーを離したときに続きへ戻る（useWritingFocus）
      e.currentTarget.blur()
    }
    if (e.key === 'Escape') {
      isCancelled.current = true
      setDraft(null)
      e.currentTarget.blur()
      isCancelled.current = false
      onCancel?.()
    }
  }

  const shared = {
    value: text,
    placeholder,
    'aria-label': label,
    onKeyDown: handleKeyDown,
    onBlur: commit,
  }
  if (isMultiline) {
    return (
      <textarea
        ref={areaRef}
        rows={Math.min(MAX_ROWS, text.split('\n').length)}
        onChange={(e) => setDraft(e.target.value)}
        className={`w-full min-w-0 resize-y rounded border border-line bg-raised px-2 py-1.5 text-sm text-ink placeholder:text-sub focus:border-accent focus:outline-none ${className}`}
        {...shared}
      />
    )
  }
  return (
    <input
      ref={inputRef}
      type="text"
      onChange={(e) => setDraft(e.target.value)}
      className={`${INPUT_CLASS} ${className}`}
      {...shared}
    />
  )
}
