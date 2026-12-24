'use client'

import { LayoutColumnIcon, LayoutFreeIcon, LayoutRowIcon } from '@/components/icons'
import NumberInput from '@/components/ui/NumberInput'
import Segmented from '@/components/ui/Segmented'
import { STYLE_LABELS } from '@/lib/editor/labels'
import type { FrameLayout } from '@/lib/frames/frameTypes'
import { useCanvasStore } from '@/lib/store'

export const MAX_GAP = 400

export const DIRECTION_OPTIONS = [
  { value: 'none', label: STYLE_LABELS.layoutNone, Icon: LayoutFreeIcon },
  { value: 'row', label: STYLE_LABELS.layoutRow, Icon: LayoutRowIcon },
  { value: 'column', label: STYLE_LABELS.layoutColumn, Icon: LayoutColumnIcon },
] as const

interface LayoutControlProps {
  layout: FrameLayout | null
}

// フレームの中身を、自由に置くか、自動で並べるか
export default function LayoutControl({ layout }: LayoutControlProps) {
  const setFrameLayout = useCanvasStore((s) => s.setFrameLayout)
  return (
    <>
      <Segmented
        label={STYLE_LABELS.layout}
        options={DIRECTION_OPTIONS}
        value={layout?.direction ?? 'none'}
        onChange={(next) => setFrameLayout(next === 'none' ? null : { direction: next })}
      />
      {layout && (
        <NumberInput
          label={STYLE_LABELS.layoutGap}
          value={layout.gap}
          onChange={(gap) => setFrameLayout({ gap })}
          min={0}
          max={MAX_GAP}
          mark={STYLE_LABELS.layoutGap}
          className="w-20 flex-shrink-0"
        />
      )}
    </>
  )
}
