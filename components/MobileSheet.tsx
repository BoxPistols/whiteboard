'use client'

import { useEffect } from 'react'
import { XIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { togglePanel, type PanelSide } from '@/lib/editor/panels'
import { revealSelection } from '@/lib/editor/reveal'
import LeftPanel from './LeftPanel'
import PropertiesPanel from './PropertiesPanel'

interface MobileSheetProps {
  side: PanelSide
}

// 狭い画面で、パネルを下から出す。上半分にボードを残し、変化を見ながら操作できるようにする
export default function MobileSheet({ side }: MobileSheetProps) {
  // ボードの高さが変わったあとに、選択中の要素を見える位置へ動かす
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(revealSelection)
    })
    return () => cancelAnimationFrame(frame)
  }, [side])

  return (
    <section
      aria-label={side === 'left' ? PANEL_LABELS.leftPanel : PANEL_LABELS.properties}
      className="relative h-[45dvh] flex-shrink-0 touch-pan-y border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]"
    >
      {side === 'left' ? <LeftPanel /> : <PropertiesPanel />}
      <div className="absolute right-1 top-1 z-10">
        <IconButton label={PANEL_LABELS.close} hasTip={false} onClick={() => togglePanel(side)}>
          <XIcon />
        </IconButton>
      </div>
    </section>
  )
}
