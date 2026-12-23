'use client'

import { DashedLineIcon, ElbowLineIcon, SolidLineIcon, StraightLineIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import PopoverButton from '@/components/ui/PopoverButton'
import Segmented from '@/components/ui/Segmented'
import { EDITOR_LABELS, PANEL_LABELS, STYLE_LABELS } from '@/lib/editor/labels'
import type { LineShape } from '@/lib/geometry/linear'

// よく使う太さ。右の数値は、ボタンに描く見本の太さ
const WIDTHS = [
  { value: 1, sample: 1 },
  { value: 2, sample: 2 },
  { value: 4, sample: 4 },
  { value: 8, sample: 7 },
] as const
export const DASH_OPTIONS = [
  { value: 'solid', label: STYLE_LABELS.solid, Icon: SolidLineIcon },
  { value: 'dashed', label: STYLE_LABELS.dashed, Icon: DashedLineIcon },
] as const
export const LINE_SHAPE_OPTIONS = [
  { value: 'straight', label: STYLE_LABELS.straight, Icon: StraightLineIcon },
  { value: 'elbow', label: STYLE_LABELS.elbow, Icon: ElbowLineIcon },
] as const

interface StrokeWidthButtonsProps {
  value: number | undefined
  onChange: (width: number) => void
}

// 線の太さを、見本から選ぶ
export function StrokeWidthButtons({ value, onChange }: StrokeWidthButtonsProps) {
  return (
    <div role="group" aria-label={STYLE_LABELS.lineWidth} className="flex items-center gap-0.5">
      {WIDTHS.map(({ value: width, sample }) => (
        <IconButton
          key={width}
          label={`${STYLE_LABELS.lineWidth} ${width}`}
          isActive={value === width}
          onClick={() => onChange(width)}
        >
          <span className="w-4 rounded-full bg-current" style={{ height: sample }} />
        </IconButton>
      ))}
    </div>
  )
}

interface StrokeControlProps extends StrokeWidthButtonsProps {
  isDashed: boolean | undefined
  onDashedChange: (isDashed: boolean) => void
  // 線・矢印のときだけ、形も選べる
  hasShape?: boolean
  shape?: LineShape
  onShapeChange?: (shape: LineShape) => void
}

// 線の太さと、実線・破線、まっすぐ・かぎ形
export default function StrokeControl({
  value,
  onChange,
  isDashed,
  onDashedChange,
  hasShape,
  shape,
  onShapeChange,
}: StrokeControlProps) {
  const Icon = isDashed ? DashedLineIcon : SolidLineIcon
  const dash = isDashed === undefined ? undefined : isDashed ? 'dashed' : 'solid'
  const names = [
    value && Math.round(value * 10) / 10,
    DASH_OPTIONS.find((option) => option.value === dash)?.label,
  ].map((name) => name ?? PANEL_LABELS.mixed)
  return (
    <PopoverButton
      label={STYLE_LABELS.lineStyle}
      value={[...new Set(names)].join(EDITOR_LABELS.separator)}
      side="top"
      gap={12}
      face={<Icon size={18} />}
    >
      <div className="flex flex-wrap items-center gap-2">
        <StrokeWidthButtons value={value} onChange={onChange} />
        <span className="h-5 w-px bg-line" />
        <Segmented
          label={STYLE_LABELS.lineStyle}
          options={DASH_OPTIONS}
          value={dash}
          onChange={(next) => onDashedChange(next === 'dashed')}
        />
        {hasShape && (
          <Segmented
            label={STYLE_LABELS.lineShape}
            options={LINE_SHAPE_OPTIONS}
            value={shape}
            onChange={(next) => onShapeChange?.(next)}
          />
        )}
      </div>
    </PopoverButton>
  )
}
