'use client'

import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'
import { useCommitOnOutsidePress } from '@/hooks/useCommitOnOutsidePress'

const DEFAULT_CLASS =
  'w-full min-w-0 px-2 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'

type NumberInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'onChange' | 'value' | 'min' | 'max'
> & {
  value: number
  onValueChange: (value: number) => void
  min?: number
  max?: number
}

// type=number の共通入力。
// - キー入力は Enter / フォーカス移動で確定する（「200」の途中の「2」で図形が潰れないように）。
//   矢印キーとスピナーは 1 回ごとに確定する。
// - フォーカス中のホイールで値が勝手に変わる事故を onWheel blur で抑止（プロジェクト共通規約）。
// - 空や不正な入力は確定せず、元の値へ戻す。
export default function NumberInput({
  value,
  onValueChange,
  className,
  min,
  max,
  ...rest
}: NumberInputProps) {
  const ref = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<string | null>(null)

  // 選択対象の切り替えなどで外から値が変わったら、入力途中の値は捨てる
  useEffect(() => setDraft(null), [value])

  const commit = (raw: string | null) => {
    setDraft(null)
    if (raw === null) return
    const parsed = parseInt(raw, 10)
    if (Number.isNaN(parsed)) return
    const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, parsed))
    if (next !== value) onValueChange(next)
  }
  useCommitOnOutsidePress(ref, () => commit(draft))

  return (
    <input
      ref={ref}
      type="number"
      className={className ?? DEFAULT_CLASS}
      value={draft ?? value}
      min={min}
      max={max}
      onChange={(e) => {
        // 文字の入力には inputType が付き、スピナーや矢印キーでの増減には付かない
        const isTyping = !!(e.nativeEvent as InputEvent).inputType
        if (isTyping) setDraft(e.target.value)
        else commit(e.target.value)
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter') commit(draft)
        if (e.key === 'Escape') setDraft(null)
      }}
      onBlur={() => commit(draft)}
      onWheel={(e) => (e.currentTarget as HTMLInputElement).blur()}
      {...rest}
    />
  )
}
