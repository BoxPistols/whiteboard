'use client'

import TextInput from '@/components/ui/TextInput'
import { COLOR_LABELS, PANEL_LABELS } from '@/lib/editor/labels'

// #rgb / #rrggbb（# は省略できる）
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

const normalize = (input: string): string | null => {
  const [, digits] = HEX.exec(input.normalize('NFKC').trim()) ?? []
  if (!digits) return null
  const full = digits.length === 3 ? [...digits].map((c) => c + c).join('') : digits
  return `#${full.toUpperCase()}`
}

interface HexInputProps {
  // 選んだ要素ごとに違うときは undefined
  value: string | undefined
  onChange: (hex: string) => void
  label?: string
}

// 色の番号を直接入れる欄。読み取れない値は捨てて、元に戻す
export default function HexInput({ value, onChange, label = COLOR_LABELS.hex }: HexInputProps) {
  return (
    <TextInput
      label={label}
      value={value ?? ''}
      placeholder={value === undefined ? PANEL_LABELS.mixed : undefined}
      onCommit={(draft) => {
        const hex = normalize(draft)
        if (hex && hex !== value) onChange(hex)
      }}
      className="tabular-nums"
    />
  )
}
