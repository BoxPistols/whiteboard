'use client'

import { useRef } from 'react'
import { SearchIcon, XIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { INPUT_CLASS } from '@/components/ui/styles'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'

interface SearchFieldProps {
  value: string
  onChange: (value: string) => void
}

// 名前で絞り込む欄。✕ か Esc で、すべてを見せる状態に戻す
export default function SearchField({ value, onChange }: SearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || e.nativeEvent.isComposing || !value) return
    e.stopPropagation()
    onChange('')
  }

  return (
    <div className="relative">
      <SearchIcon
        size={16}
        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-sub"
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        placeholder={COMPONENT_LABELS.search}
        aria-label={COMPONENT_LABELS.search}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className={`${INPUT_CLASS} pl-8 pr-8 touch:pr-11 [&::-webkit-search-cancel-button]:hidden`}
      />
      {value && (
        <span className="absolute right-0.5 top-1/2 flex -translate-y-1/2 touch:right-0">
          <IconButton
            label={COMPONENT_LABELS.clearSearch}
            size="sm"
            tipAlign="end"
            onClick={() => {
              onChange('')
              inputRef.current?.focus()
            }}
          >
            <XIcon size={16} />
          </IconButton>
        </span>
      )}
    </div>
  )
}
