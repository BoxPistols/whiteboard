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

// 色の見本・番号・不透明度を並べる。番号が読めないほど狭いときは、不透明度を次の行に送る
export default function ColorRow({ label, face, value, onChange, ...picker }: ColorRowProps) {
  const isMixed = value === undefined
  const { hex, alpha } = parseColor(value ?? '')
  // 色を選んでも、透け具合は変えない（塗っていないときは、透けない色にする）
  const percent = Math.round((isMixed ? (picker.sharedAlpha ?? 1) : alpha) * 100) || 100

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
          value={isMixed ? undefined : isEmptyColor(value) ? '' : hex}
          onChange={(next) => onChange(toColor(next, percent))}
        />
      </div>
      <OpacityInput
        label={`${label}${PANEL_LABELS.opacityOf}`}
        value={value}
        onChange={onChange}
        sharedAlpha={picker.sharedAlpha}
        onAdjust={picker.onAdjust}
        className="ml-auto w-[4.25rem] flex-shrink-0"
      />
    </div>
  )
}
