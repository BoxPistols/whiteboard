'use client'

import ColorButton from '@/components/color/ColorButton'
import HexInput from '@/components/color/HexInput'
import type { ColorPickerProps } from '@/components/color/ColorPicker'
import NumberInput from '@/components/ui/NumberInput'
import { hexToRgba, parseColor } from '@/lib/colorUtils'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { TRANSPARENT } from '@/lib/editor/swatches'

interface ColorRowProps extends ColorPickerProps {
  label: string
  face?: 'fill' | 'stroke' | 'text'
}

const toColor = (hex: string, percent: number): string =>
  percent >= 100 ? hex : hexToRgba(hex, percent / 100)

// 色の見本・番号・不透明度を1行に並べる
export default function ColorRow({ label, face, value, onChange, ...picker }: ColorRowProps) {
  const isEmpty = value === TRANSPARENT || value === ''
  const { hex, alpha } = parseColor(value ?? '')
  const percent = Math.round((isEmpty ? 0 : alpha) * 100)

  return (
    <div className="flex items-center gap-1.5">
      <ColorButton
        label={label}
        face={face}
        side="bottom"
        align="end"
        value={value}
        onChange={onChange}
        {...picker}
      />
      <HexInput
        label={label}
        value={value === undefined ? undefined : isEmpty ? '' : hex}
        onChange={(next) => onChange(toColor(next, percent || 100))}
      />
      <NumberInput
        label={`${label}${PANEL_LABELS.opacityOf}`}
        value={value === undefined ? undefined : percent}
        onChange={(next) => onChange(toColor(hex, next))}
        min={0}
        max={100}
        unit="%"
        className="w-[68px] flex-shrink-0"
      />
    </div>
  )
}
