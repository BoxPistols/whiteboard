'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useCommitOnOutsidePress } from '@/hooks/useCommitOnOutsidePress'
import { undoFromField } from '@/lib/commands/fieldUndo'
import { evaluate } from '@/lib/dom/evaluate'
import { PANEL_LABELS } from '@/lib/editor/labels'

interface NumberInputProps {
  label: string
  // 選んだ要素ごとに違うときは undefined（「混在」と表示する）
  value: number | undefined
  onChange: (value: number) => void
  // 値が要素ごとに違うときの ↑↓。渡した関数で、要素ごとの値から次の値を求める
  onStep?: (step: (current: number) => number) => void
  min?: number
  max?: number
  // 左端に添える短い記号やアイコン
  mark?: ReactNode
  // 右端に添える単位
  unit?: string
  isDisabled?: boolean
  className?: string
}

const BIG_STEP = 10
const PRECISION = 100

const round = (value: number): number => Math.round(value * PRECISION) / PRECISION

// 数値の入力欄。式（例: 120*2）も使え、↑↓で1、Shift を押しながらで10ずつ変わる。
// 打っている途中の値は手元に置き、Enter か、欄を離れたときに確定する
// （「200」の途中の「2」で、図形がつぶれないように）
export default function NumberInput({
  label,
  value,
  onChange,
  onStep,
  min = -Infinity,
  max = Infinity,
  mark,
  unit,
  isDisabled,
  className = '',
}: NumberInputProps) {
  const ref = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const original = value === undefined ? '' : String(round(value))

  // 選択の切り替えなどで外から値が変わったら、打ちかけの値は捨てる
  useEffect(() => {
    setDraft(null)
    // 取り消しで値が戻ったときも、続けて打てば置き換わるようにする
    if (document.activeElement === ref.current) ref.current?.select()
  }, [value])

  const clamp = (next: number): number => Math.min(max, Math.max(min, round(next)))
  const apply = (next: number) => {
    const clamped = clamp(next)
    if (value === undefined || clamped !== round(value)) onChange(clamped)
  }
  const commit = () => {
    setDraft(null)
    const next = draft === null ? null : evaluate(draft)
    if (next !== null) apply(next)
  }
  useCommitOnOutsidePress(ref, commit)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    const input = e.currentTarget
    if (undoFromField(e.nativeEvent, draft, original)) setDraft(null)
    else if (e.key === 'Enter') {
      e.preventDefault()
      // 欄を離れると確定する。ボードの文字を書いている途中なら、キーを離したときに続きへ戻る（useWritingFocus）
      input.blur()
    } else if (e.key === 'Escape') {
      setDraft(null)
      // 打ちかけの値を捨ててから離れる
      requestAnimationFrame(() => input.blur())
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const base = (draft === null ? null : evaluate(draft)) ?? value
      const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? BIG_STEP : 1)
      if (base === undefined) onStep?.((current) => clamp(current + delta))
      else apply(base + delta)
      setDraft(null)
      requestAnimationFrame(() => input.select())
    }
  }

  return (
    <label
      title={label}
      className={`flex h-8 min-w-0 items-center gap-1.5 rounded border border-line bg-raised px-2 text-sm text-ink focus-within:border-accent touch:h-11 ${
        isDisabled ? 'opacity-45' : ''
      } ${className}`}
    >
      {mark && (
        <span aria-hidden="true" className="flex-shrink-0 text-xs text-sub">
          {mark}
        </span>
      )}
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        aria-label={label}
        disabled={isDisabled}
        value={draft ?? original}
        placeholder={value === undefined ? PANEL_LABELS.mixed : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={handleKeyDown}
        onBlur={commit}
        className="w-full min-w-0 bg-transparent tabular-nums outline-none placeholder:text-sub"
      />
      {unit && (
        <span aria-hidden="true" className="flex-shrink-0 text-xs text-sub">
          {unit}
        </span>
      )}
    </label>
  )
}
