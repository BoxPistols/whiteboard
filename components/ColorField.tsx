'use client'

import { useMemo, useState } from 'react'
import { hexToRgba, parseColor } from '@/lib/colorUtils'
import { PANEL_LABELS } from '@/lib/editor/labels'
import ColorPalette from './ColorPalette'
import HexColorInput from './HexColorInput'
import NumberInput from './NumberInput'
import { ChevronDownIcon, ChevronRightIcon } from './icons'

interface ColorFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
}

const toColor = (hex: string, alpha: number) => (alpha === 1 ? hex : hexToRgba(hex, alpha))

// 色見本・HEX・不透明度を1行にまとめ、パレットは必要なときだけ開く
export default function ColorField({ label, value, onChange }: ColorFieldProps) {
  const [isPaletteOpen, setIsPaletteOpen] = useState(false)
  const { hex, alpha } = useMemo(() => parseColor(value), [value])
  const Chevron = isPaletteOpen ? ChevronDownIcon : ChevronRightIcon

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          className="h-7 w-8 flex-shrink-0 cursor-pointer rounded border border-gray-300 bg-white p-0.5 dark:border-gray-600 dark:bg-gray-800"
          value={hex}
          onChange={(e) => onChange(toColor(e.target.value, alpha))}
          aria-label={label}
        />
        <div className="min-w-0 flex-1">
          <HexColorInput value={hex} onChange={(next) => onChange(toColor(next, alpha))} />
        </div>
        <label className="flex w-16 flex-shrink-0 items-center gap-1 text-xs text-gray-600 dark:text-gray-400">
          <NumberInput
            value={Math.round(alpha * 100)}
            onValueChange={(v) => onChange(toColor(hex, v / 100))}
            min={0}
            max={100}
            aria-label={`${label}の${PANEL_LABELS.opacity}`}
          />
          %
        </label>
      </div>
      <button
        type="button"
        onClick={() => setIsPaletteOpen((v) => !v)}
        aria-expanded={isPaletteOpen}
        className="flex items-center gap-1 text-xs text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
      >
        <Chevron size={12} />
        {PANEL_LABELS.palette}
      </button>
      {isPaletteOpen && (
        <ColorPalette currentColor={hex} onColorSelect={(c) => onChange(toColor(c, alpha))} />
      )}
    </div>
  )
}
