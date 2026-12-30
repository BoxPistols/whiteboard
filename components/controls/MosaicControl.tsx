'use client'

import { MosaicCoarseIcon, MosaicFineIcon, MosaicIcon } from '@/components/icons'
import Segmented from '@/components/ui/Segmented'
import { DEFAULT_MOSAIC_SIZE } from '@/lib/canvas/mosaic'
import { STYLE_LABELS } from '@/lib/editor/labels'

const SIZE_OPTIONS = [
  { value: 8, label: STYLE_LABELS.mosaicFine, Icon: MosaicFineIcon },
  { value: DEFAULT_MOSAIC_SIZE, label: STYLE_LABELS.mosaicMedium, Icon: MosaicIcon },
  { value: 32, label: STYLE_LABELS.mosaicCoarse, Icon: MosaicCoarseIcon },
]

interface MosaicControlProps {
  // 選んだ要素ごとに違うときは undefined
  value: number | undefined
  onChange: (size: number) => void
}

// モザイクの粗さを3つから選ぶ
export default function MosaicControl({ value, onChange }: MosaicControlProps) {
  return (
    <Segmented
      label={STYLE_LABELS.mosaicSize}
      options={SIZE_OPTIONS}
      value={value}
      onChange={onChange}
    />
  )
}
