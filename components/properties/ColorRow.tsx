'use client'

import ColorButton from '@/components/color/ColorButton'
import HexInput from '@/components/color/HexInput'
import type { ColorPickerProps } from '@/components/color/ColorPicker'
import OpacityInput, { isEmptyColor, toColor } from '@/components/color/OpacityInput'
import { parseColor } from '@/lib/colorUtils'
import { PANEL_LABELS } from '@/lib/editor/labels'

interface ColorRowProps extends ColorPickerProps {
  label: string
  face?: 'fill' | 'stroke' | 'text'
}

// 色の見本・番号・不透明度を1行に並べる
export default function ColorRow({ label, face, value, onChange, ...picker }: ColorRowProps) {
  const isMixed = value === undefined
  const { hex, alpha } = parseColor(value ?? '')
  // 色を選んでも、透け具合は変えない（塗っていないときは、透けない色にする）
  const percent = Math.round((isMixed ? (picker.sharedAlpha ?? 1) : alpha) * 100) || 100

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
        value={isMixed ? undefined : isEmptyColor(value) ? '' : hex}
        onChange={(next) => onChange(toColor(next, percent))}
      />
      <OpacityInput
        label={`${label}の${PANEL_LABELS.opacity}`}
        value={value}
        onChange={onChange}
        sharedAlpha={picker.sharedAlpha}
        onAdjust={picker.onAdjust}
        className="w-[68px] flex-shrink-0"
      />
    </div>
  )
}
