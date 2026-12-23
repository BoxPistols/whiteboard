'use client'

import PopoverButton from '@/components/ui/PopoverButton'
import type { Placement } from '@/lib/dom/placement'
import { TRANSPARENT } from '@/lib/editor/swatches'
import ColorPicker, { type ColorPickerProps } from './ColorPicker'

interface ColorButtonProps extends ColorPickerProps, Partial<Placement> {
  label: string
  // 何の色かを形で示す（面・枠・文字）
  face?: 'fill' | 'stroke' | 'text'
  size?: 'sm' | 'md'
}

// 値がそろっていないことを、半分ずつの色で示す
const MIXED_STYLE = {
  background: 'linear-gradient(135deg, oklch(var(--sub)) 50%, oklch(var(--raised)) 50%)',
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
          className="h-1 w-4 rounded-sm ring-1 ring-inset ring-ink/20"
          style={color === undefined ? MIXED_STYLE : { backgroundColor: paint }}
        />
      </span>
    )
  }
  return (
    <span
      className="relative flex h-5 w-5 items-center justify-center overflow-hidden rounded-full ring-1 ring-inset ring-ink/20"
      style={color === undefined ? MIXED_STYLE : { backgroundColor: paint }}
    >
      {kind === 'stroke' && color !== undefined && !isEmpty && (
        <span className="h-2.5 w-2.5 rounded-full bg-raised ring-1 ring-ink/20" />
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
