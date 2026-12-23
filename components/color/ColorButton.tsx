'use client'

import PopoverButton from '@/components/ui/PopoverButton'
import { COLOR_EDGE_CLASS } from '@/components/ui/styles'
import type { Placement } from '@/lib/dom/placement'
import { STICKY_COLORS } from '@/lib/editor/sticky'
import { describeColor, TRANSPARENT } from '@/lib/editor/swatches'
import ColorPicker, { type ColorPickerProps } from './ColorPicker'
import { MIXED_STYLE } from './mixedStyle'

interface ColorButtonProps extends ColorPickerProps, Partial<Placement> {
  label: string
  // 何の色かを形で示す（面・枠・文字）
  face?: 'fill' | 'stroke' | 'text'
  size?: 'sm' | 'md'
}

interface FaceProps {
  color: string | undefined
  kind: 'fill' | 'stroke' | 'text'
}

function Face({ color, kind }: FaceProps) {
  const isEmpty = color === TRANSPARENT || color === ''
  const paint = isEmpty ? undefined : color
  if (kind === 'text') {
    return (
      <span className="flex flex-col items-center gap-0.5 leading-none">
        <span className="text-sm font-semibold">A</span>
        <span
          className={`h-1.5 w-4 rounded-sm ${COLOR_EDGE_CLASS}`}
          style={color === undefined ? MIXED_STYLE : { background: paint }}
        />
      </span>
    )
  }
  return (
    <span
      className={`relative flex h-5 w-5 items-center justify-center overflow-hidden rounded-full ${COLOR_EDGE_CLASS}`}
      style={color === undefined ? MIXED_STYLE : { background: paint }}
    >
      {kind === 'stroke' && color !== undefined && !isEmpty && (
        <span className="h-2.5 w-2.5 rounded-full bg-raised ring-1 ring-sub/80" />
      )}
      {isEmpty && (
        <svg viewBox="0 0 20 20" className="absolute inset-0 text-danger" aria-hidden="true">
          <path d="M3 17L17 3" stroke="currentColor" strokeWidth="2" />
        </svg>
      )}
    </span>
  )
}

// いまの色を見せるボタン。押すと、色を選ぶ小窓が開く
export default function ColorButton({
  label,
  face = 'fill',
  size = 'md',
  side = 'top',
  align = 'center',
  value,
  ...picker
}: ColorButtonProps) {
  return (
    <PopoverButton
      label={label}
      value={describeColor(value, picker.variant === 'sticky' ? STICKY_COLORS : undefined)}
      size={size}
      side={side}
      align={align}
      gap={12}
      popoverClassName="p-3"
      face={<Face color={value} kind={face} />}
    >
      <ColorPicker value={value} {...picker} />
    </PopoverButton>
  )
}
