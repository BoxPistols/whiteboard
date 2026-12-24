'use client'

import { useRef } from 'react'
import { XIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { usePanelFocus } from '@/hooks/usePanelFocus'
import { useRevealOnOpen } from '@/hooks/useRevealOnOpen'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { togglePanel, type PanelSide } from '@/lib/editor/panels'
import LeftPanel from './LeftPanel'
import PropertiesPanel from './PropertiesPanel'

interface MobileSheetProps {
  side: PanelSide
}

// 狭い画面で、パネルを下から出す。上半分にボードを残し、変化を見ながら操作できるようにする。
// 横にしたスマートフォンのように低い画面では、中身が見えるように少し高くする
export default function MobileSheet({ side }: MobileSheetProps) {
  const ref = useRef<HTMLElement>(null)
  useRevealOnOpen(side)
  usePanelFocus(ref, side)

  return (
    <aside
      ref={ref}
      aria-label={side === 'left' ? PANEL_LABELS.leftPanel : PANEL_LABELS.properties}
      className="relative h-[45dvh] [@media(max-height:30rem)]:h-[60dvh] flex-shrink-0 touch-pan-y border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]"
    >
      {side === 'left' ? <LeftPanel /> : <PropertiesPanel />}
      <div className="absolute right-1 top-1 z-10">
        <IconButton label={PANEL_LABELS.close} onClick={() => togglePanel(side)}>
          <XIcon />
        </IconButton>
      </div>
    </aside>
  )
}
