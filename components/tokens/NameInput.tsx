'use client'

import { useEffect, useRef } from 'react'
import TextInput from '@/components/ui/TextInput'

interface NameInputProps {
  label: string
  value: string
  // 作った直後は、名前をすぐ打てるようにする
  isNaming?: boolean
  onRename: (name: string) => void
  // 変えずに終えたとき
  onCancel?: () => void
  className?: string
}

// 名前の入力欄。作った直後は、名前の後ろだけを選んだ状態で始める
export default function NameInput({
  label,
  value,
  isNaming = false,
  onRename,
  onCancel,
  className,
}: NameInputProps) {
  const ref = useRef<HTMLDivElement>(null)

  // 用途を表す先頭（radius/ など）を残して打ち替えられるよう、後ろだけを選んでおく
  useEffect(() => {
    const input = ref.current?.querySelector('input')
    if (!isNaming || !input || input !== document.activeElement) return
    input.setSelectionRange(value.lastIndexOf('/') + 1, value.length)
  }, [isNaming, value])

  return (
    <div ref={ref} className="min-w-0 flex-1">
      <TextInput
        label={label}
        value={value}
        isAutoFocus={isNaming}
        onCommit={onRename}
        onCancel={onCancel}
        className={className}
      />
    </div>
  )
}
