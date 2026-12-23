'use client'

import ColorButton from '@/components/color/ColorButton'
import HexInput from '@/components/color/HexInput'
import { hexToRgba, parseColor } from '@/lib/colorUtils'
import { COLOR_LABELS } from '@/lib/editor/labels'
import { TRANSPARENT } from '@/lib/editor/swatches'

interface TokenColorInputProps {
  label: string
  value: string
  onChange: (value: string) => void
}

// トークンの色の入力欄。見本を押すと色を選ぶ小窓が開き、番号でも入れられる
export default function TokenColorInput({ label, value, onChange }: TokenColorInputProps) {
  const { hex, alpha } = parseColor(value)
  const isEmpty = value === TRANSPARENT

  return (
    <div className="flex min-w-0 items-center gap-1">
      <ColorButton
        label={label}
        side="bottom"
        align="start"
        hasTransparent={false}
        value={value}
        onChange={onChange}
      />
      <div className="min-w-0 flex-1">
        <HexInput
          label={`${label} ${COLOR_LABELS.hex}`}
          value={isEmpty ? '' : hex}
          onChange={(next) => onChange(isEmpty || alpha === 1 ? next : hexToRgba(next, alpha))}
        />
      </div>
    </div>
  )
}
