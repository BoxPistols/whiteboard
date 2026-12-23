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

// 色の見本・番号・不透明度を並べる。番号が読めないほど狭いときは、不透明度を次の行に送る
export default function ColorRow({ label, face, value, onChange, ...picker }: ColorRowProps) {
  const isEmpty = value === TRANSPARENT || value === ''
  const { hex, alpha } = parseColor(value ?? '')
  const percent = Math.round((isEmpty ? 0 : alpha) * 100)

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <ColorButton
        label={label}
        face={face}
        side="bottom"
        align="end"
        value={value}
        onChange={onChange}
        {...picker}
      />
      <div className="min-w-[5.5rem] flex-1">
        <HexInput
          label={label}
          value={value === undefined ? undefined : isEmpty ? '' : hex}
          onChange={(next) => onChange(toColor(next, percent || 100))}
        />
      </div>
      <NumberInput
        label={`${label}${PANEL_LABELS.opacityOf}`}
        value={value === undefined ? undefined : percent}
        onChange={(next) => onChange(toColor(hex, next))}
        min={0}
        max={100}
        unit="%"
        className="ml-auto w-[4.25rem] flex-shrink-0"
      />
    </div>
  )
}
