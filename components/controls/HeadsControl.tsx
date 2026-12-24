'use client'

import { HeadBothIcon, HeadEndIcon, HeadNoneIcon } from '@/components/icons'
import PopoverButton from '@/components/ui/PopoverButton'
import Segmented from '@/components/ui/Segmented'
import type { LineHeads } from '@/lib/canvasUtils'
import { PANEL_LABELS, STYLE_LABELS } from '@/lib/editor/labels'

export const HEAD_OPTIONS = [
  { value: 'none', label: STYLE_LABELS.headNone, Icon: HeadNoneIcon },
  { value: 'end', label: STYLE_LABELS.headEnd, Icon: HeadEndIcon },
  { value: 'both', label: STYLE_LABELS.headBoth, Icon: HeadBothIcon },
] as const

interface HeadsControlProps {
  value: LineHeads | undefined
  onChange: (heads: LineHeads) => void
}

// 矢じりを付ける端
export default function HeadsControl({ value, onChange }: HeadsControlProps) {
  const { Icon, label } = HEAD_OPTIONS.find((option) => option.value === value) ?? HEAD_OPTIONS[1]
  return (
    <PopoverButton
      label={STYLE_LABELS.heads}
      value={value ? label : PANEL_LABELS.mixed}
      side="top"
      gap={12}
      face={<Icon size={18} />}
    >
      <Segmented
        label={STYLE_LABELS.heads}
        options={HEAD_OPTIONS}
        value={value}
        onChange={onChange}
      />
    </PopoverButton>
  )
}
