'use client'

import { useCallback, useState } from 'react'
import type { fabric } from 'fabric'
import AlignmentPanel from '@/components/AlignmentPanel'
import { useSelectionAnchor } from '@/hooks/canvas/useSelectionAnchor'
import { runCommand } from '@/lib/commands/commands'
import { MULTI_SELECTION_ID } from '@/lib/editor/objectProps'
import type { SceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore } from '@/lib/store'

const GAP = 12
const BAR_HEIGHT = 40

interface SelectionBarProps {
  canvas: fabric.Canvas | null
}

// 選んだ要素のそばに出す操作バー
export default function SelectionBar({ canvas }: SelectionBarProps) {
  const [box, setBox] = useState<SceneBox | null>(null)
  const handleChange = useCallback((next: SceneBox | null) => setBox(next), [])
  useSelectionAnchor(canvas, handleChange)
  const isMulti = useCanvasStore((s) => s.selectedObjectId === MULTI_SELECTION_ID)
  if (!box || !isMulti) return null

  const isAbove = box.top - GAP - BAR_HEIGHT > 0
  return (
    <div
      className="absolute z-10 -translate-x-1/2"
      style={{
        left: box.left + box.width / 2,
        top: isAbove ? box.top - GAP - BAR_HEIGHT : box.top + box.height + GAP,
      }}
    >
      <AlignmentPanel
        onAlignLeft={() => runCommand('align:left')}
        onAlignCenter={() => runCommand('align:center')}
        onAlignRight={() => runCommand('align:right')}
        onAlignTop={() => runCommand('align:top')}
        onAlignMiddle={() => runCommand('align:middle')}
        onAlignBottom={() => runCommand('align:bottom')}
        onDistributeHorizontal={() => runCommand('align:distributeH')}
        onDistributeVertical={() => runCommand('align:distributeV')}
      />
    </div>
  )
}
