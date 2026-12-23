import { useCallback, useState } from 'react'
import type { fabric } from 'fabric'
import { lockedObjectAt } from '@/lib/canvas/hitTest'
import { readLongPress } from '@/lib/canvas/longPress'
import { cancelPointerAction, isPointerActionActive } from '@/lib/canvas/pointerAction'
import { runCommand } from '@/lib/commands/commands'
import { getBoardMenu, UNLOCK_ID, type BoardMenuItem } from '@/lib/commands/boardMenu'
import type { MenuOrigin } from '@/lib/commands/commandTypes'
import { useCanvasStore } from '@/lib/store'
import { stopTextEditing } from '@/lib/text/writing'

interface BoardMenuState {
  x: number
  y: number
  origin: MenuOrigin
  groups: BoardMenuItem[][]
  lockedLayerId?: string
}

const isSelected = (canvas: fabric.Canvas, target: fabric.Object): boolean =>
  canvas.getActiveObject() === target || canvas.getActiveObjects().includes(target)

// 右クリック（指では長押し）で開くメニュー。カーソルの下にある要素を選んでから開く
export const useBoardMenu = (canvas: fabric.Canvas | null) => {
  const [menu, setMenu] = useState<BoardMenuState | null>(null)
  const close = useCallback(() => setMenu(null), [])

  const open = (e: React.MouseEvent) => {
    e.preventDefault()
    if (!canvas) return
    if (isPointerActionActive(canvas)) {
      cancelPointerAction(canvas)
      return
    }
    stopTextEditing(canvas)
    const { selectedTool, setSelectedTool, layers } = useCanvasStore.getState()
    if (selectedTool !== 'select') setSelectedTool('select')
    const target = canvas.findTarget(e.nativeEvent, false) as fabric.Object | undefined
    if (target && !isSelected(canvas, target)) canvas.setActiveObject(target, e.nativeEvent)
    if (!target) canvas.discardActiveObject(e.nativeEvent)
    canvas.requestRenderAll()

    const { x, y } = canvas.getPointer(e.nativeEvent)
    const at = { x, y }
    // ロックした要素はボード上で選べないため、ここから解除できるようにする
    const locked = target ? null : lockedObjectAt(canvas, at)
    const lockedLayerId = layers.find((l) => l.locked && l.objectId === locked?.data?.id)?.id
    const origin = { at, press: readLongPress(canvas, e.nativeEvent) }
    setMenu({
      x: e.clientX,
      y: e.clientY,
      origin,
      lockedLayerId,
      groups: getBoardMenu(!!lockedLayerId, origin),
    })
  }

  const select = (id: string) => {
    if (id === UNLOCK_ID && menu?.lockedLayerId) {
      useCanvasStore.getState().toggleLayerLock(menu.lockedLayerId)
    } else runCommand(id, menu?.origin)
  }

  return { menu, open, close, select }
}
