'use client'

import type { ComponentType } from 'react'
import type { AlignMode } from '@/lib/slices/editSlice'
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
  label: string
  Icon: ComponentType<IconProps>
}

const ITEMS: AlignItem[] = [
  { mode: 'left', label: '左をそろえる', Icon: AlignLeftIcon },
  { mode: 'center', label: '左右の中央をそろえる', Icon: AlignCenterHIcon },
  { mode: 'right', label: '右をそろえる', Icon: AlignRightIcon },
  { mode: 'distributeH', label: '横に等間隔で並べる', Icon: DistributeHorizontalIcon },
  { mode: 'top', label: '上をそろえる', Icon: AlignTopIcon },
  { mode: 'middle', label: '上下の中央をそろえる', Icon: AlignMiddleVIcon },
  { mode: 'bottom', label: '下をそろえる', Icon: AlignBottomIcon },
  { mode: 'distributeV', label: '縦に等間隔で並べる', Icon: DistributeVerticalIcon },
]

// 選んだ要素をそろえるボタン。1段目が横方向、2段目が縦方向
export default function AlignmentPanel({ onAlign, canDistribute }: AlignmentPanelProps) {
  return (
    <div className="grid grid-cols-4 gap-1">
      {ITEMS.map(({ mode, label, Icon }) => (
        <IconButton
          key={mode}
          label={label}
          disabled={mode.startsWith('distribute') && !canDistribute}
          onClick={() => onAlign(mode)}
        >
          <Icon size={18} />
        </IconButton>
      ))}
    </div>
  )
}
