'use client'

import { useRef } from 'react'
import FrameNameInput from '@/components/board/FrameNameInput'
import SelectionStatus from '@/components/board/SelectionStatus'
import ComponentEditBanner from '@/components/ComponentEditBanner'
import Menu from '@/components/ui/Menu'
import { useBoard } from '@/hooks/canvas/useBoard'
import { useBoardDrop } from '@/hooks/canvas/useBoardDrop'
import { useBoardMenu } from '@/hooks/canvas/useBoardMenu'
import { useFabricCanvas } from '@/hooks/canvas/useFabricCanvas'
import { EDITOR_LABELS } from '@/lib/editor/labels'

// 絵を描くボード。操作の中身は hooks/canvas にあり、ここでは表示する部品だけを並べる
export default function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const canvas = useFabricCanvas(canvasRef)
  useBoard(canvas)
  const isFileOver = useBoardDrop(canvas)
  const { menu, open, close, select } = useBoardMenu(canvas)

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div
        role="region"
        aria-label={EDITOR_LABELS.board}
        className="absolute inset-0"
        onContextMenu={open}
      >
        <canvas ref={canvasRef} />
        <SelectionStatus canvas={canvas} />
      </div>
      {isFileOver && (
        <div className="pointer-events-none absolute inset-0 border-2 border-accent" />
      )}
      <FrameNameInput />
      <ComponentEditBanner />
      {menu && (
        <Menu
          key={`${menu.x},${menu.y}`}
          label={EDITOR_LABELS.boardMenu}
          at={menu.rect ?? menu}
          groups={menu.groups}
          onSelect={select}
          onClose={close}
        />
      )}
    </div>
  )
}
