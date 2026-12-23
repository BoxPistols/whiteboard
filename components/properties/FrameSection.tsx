'use client'

import {
  AlignBottomIcon,
  AlignCenterHIcon,
  AlignLeftIcon,
  AlignMiddleVIcon,
  AlignRightIcon,
  AlignTopIcon,
} from '@/components/icons'
import { DIRECTION_OPTIONS, MAX_GAP } from '@/components/controls/LayoutControl'
import NumberInput from '@/components/ui/NumberInput'
import PanelSection from '@/components/ui/PanelSection'
import Segmented from '@/components/ui/Segmented'
import { STYLE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'

// 並べる向きと直角の方向に、どこへ寄せるか
const ALIGN_OPTIONS = {
  row: [
    { value: 'start', label: STYLE_LABELS.alignTop, Icon: AlignTopIcon },
    { value: 'center', label: STYLE_LABELS.alignMiddle, Icon: AlignMiddleVIcon },
    { value: 'end', label: STYLE_LABELS.alignBottom, Icon: AlignBottomIcon },
  ],
  column: [
    { value: 'start', label: STYLE_LABELS.alignLeft, Icon: AlignLeftIcon },
    { value: 'center', label: STYLE_LABELS.alignCenter, Icon: AlignCenterHIcon },
    { value: 'end', label: STYLE_LABELS.alignRight, Icon: AlignRightIcon },
  ],
} as const

interface FrameSectionProps {
  props: ObjectProperties
}

// フレームの中の要素の並べ方
export default function FrameSection({ props }: FrameSectionProps) {
  const setFrameLayout = useCanvasStore((s) => s.setFrameLayout)
  const { kind, layout, count = 1 } = props
  if (kind !== 'frame' || count > 1) return null
  return (
    <PanelSection title={STYLE_LABELS.layout}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <Segmented
          label={STYLE_LABELS.layout}
          options={DIRECTION_OPTIONS}
          value={layout?.direction ?? 'none'}
          onChange={(next) => setFrameLayout(next === 'none' ? null : { direction: next })}
        />
        {layout && (
          <Segmented
            label={STYLE_LABELS.layoutAlign}
            options={ALIGN_OPTIONS[layout.direction]}
            value={layout.align}
            onChange={(align) => setFrameLayout({ align })}
          />
        )}
      </div>
      {layout && (
        <div className="grid grid-cols-2 gap-1.5">
          <NumberInput
            label={STYLE_LABELS.layoutGap}
            mark={STYLE_LABELS.layoutGap}
            value={layout.gap}
            onChange={(gap) => setFrameLayout({ gap })}
            min={0}
            max={MAX_GAP}
          />
          <NumberInput
            label={STYLE_LABELS.layoutPadding}
            mark={STYLE_LABELS.layoutPadding}
            value={layout.padding}
            onChange={(padding) => setFrameLayout({ padding })}
            min={0}
            max={MAX_GAP}
          />
        </div>
      )}
    </PanelSection>
  )
}
