'use client'

import type { ComponentType } from 'react'
import type { AlignMode } from '@/lib/slices/editSlice'
import { ALIGN_LABELS } from '@/lib/editor/labels'
import IconButton from './ui/IconButton'
import {
  AlignBottomIcon,
  AlignCenterHIcon,
  AlignLeftIcon,
  AlignMiddleVIcon,
  AlignRightIcon,
  AlignTopIcon,
  DistributeHorizontalIcon,
  DistributeVerticalIcon,
  type IconProps,
} from './icons'

interface AlignmentPanelProps {
  onAlign: (mode: AlignMode) => void
  // 等間隔に並べるには、3つ以上の要素が要る
  canDistribute: boolean
}

interface AlignItem {
  mode: AlignMode
  Icon: ComponentType<IconProps>
}

const ITEMS: AlignItem[] = [
  { mode: 'left', Icon: AlignLeftIcon },
  { mode: 'center', Icon: AlignCenterHIcon },
  { mode: 'right', Icon: AlignRightIcon },
  { mode: 'distributeH', Icon: DistributeHorizontalIcon },
  { mode: 'top', Icon: AlignTopIcon },
  { mode: 'middle', Icon: AlignMiddleVIcon },
  { mode: 'bottom', Icon: AlignBottomIcon },
  { mode: 'distributeV', Icon: DistributeVerticalIcon },
]

// 選んだ要素をそろえるボタン。1段目が横方向、2段目が縦方向
export default function AlignmentPanel({ onAlign, canDistribute }: AlignmentPanelProps) {
  return (
    <div className="grid grid-cols-4 gap-1">
      {ITEMS.map(({ mode, Icon }) => (
        <IconButton
          key={mode}
          label={ALIGN_LABELS[mode]}
          disabled={mode.startsWith('distribute') && !canDistribute}
          onClick={() => onAlign(mode)}
        >
          <Icon size={18} />
        </IconButton>
      ))}
    </div>
  )
}
