import { useCallback, useState } from 'react'
import type { fabric } from 'fabric'
import { lockedObjectAt } from '@/lib/canvas/hitTest'
import { cancelPointerAction, isPointerActionActive } from '@/lib/canvas/pointerAction'
import { runCommand } from '@/lib/commands/commands'
import {
  getBoardMenu,
  getWritingMenu,
  UNLOCK_ID,
  type BoardMenuItem,
} from '@/lib/commands/boardMenu'
import type { Point2D } from '@/lib/geometry/linear'
import { useCanvasStore } from '@/lib/store'
import { isPressingEditor } from '@/lib/text/inlineEditor'
import { stopTextEditing } from '@/lib/text/writing'

interface BoardMenuState {
  x: number
  y: number
  // 開いた場所（ボードの座標）。貼り付け先になる
  at: Point2D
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
    // 書いている文字の上では、書き終えずに、その文字に使う操作を並べる
    if (isPressingEditor(canvas, e.nativeEvent)) {
      const at = canvas.getPointer(e.nativeEvent)
      const groups = getWritingMenu()
      if (groups.length > 0) setMenu({ x: e.clientX, y: e.clientY, at, groups })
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
    setMenu({
      x: e.clientX,
      y: e.clientY,
      at,
      lockedLayerId,
      groups: getBoardMenu(!!lockedLayerId),
    })
  }

  const select = (id: string) => {
    if (id === UNLOCK_ID && menu?.lockedLayerId) {
      useCanvasStore.getState().toggleLayerLock(menu.lockedLayerId)
    } else runCommand(id, menu?.at)
  }

  return { menu, open, close, select }
}
