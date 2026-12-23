import { useCallback, useState } from 'react'
import type { fabric } from 'fabric'
import { useMenuKey } from '@/hooks/useMenuKey'
import { lockedObjectAt } from '@/lib/canvas/hitTest'
import { readLongPress } from '@/lib/canvas/longPress'
import { cancelPointerAction, isPointerActionActive } from '@/lib/canvas/pointerAction'
import { toScene } from '@/lib/canvas/viewport'
import { runCommand } from '@/lib/commands/commands'
import {
  getBoardMenu,
  getWritingMenu,
  UNLOCK_ID,
  type BoardMenuItem,
} from '@/lib/commands/boardMenu'
import type { MenuOrigin } from '@/lib/commands/commandTypes'
import type { AnchorRect } from '@/lib/dom/placement'
import { revealSelection } from '@/lib/editor/reveal'
import { getSelectionRect } from '@/lib/editor/selectionRect'
import { useCanvasStore } from '@/lib/store'
import { isPressingEditor } from '@/lib/text/inlineEditor'
import { stopTextEditing } from '@/lib/text/writing'

// 選んだ要素にちょうど重ねて貼ると、貼れたことが分からないため、ずらす幅
const PASTE_OFFSET = 20

interface BoardMenuState {
  x: number
  y: number
  // キーで開いたときの、選んだ要素の範囲。隠さないように、そのそばに開く
  rect?: AnchorRect
  // 開いた場所（ボードの座標）。貼り付け先になる
  origin: MenuOrigin
  groups: BoardMenuItem[][]
  lockedLayerId?: string
}

const isSelected = (canvas: fabric.Canvas, target: fabric.Object): boolean =>
  canvas.getActiveObject() === target || canvas.getActiveObjects().includes(target)

// メニューの操作は選んだ要素に対して行うため、描く道具を持っていたら選択に戻す
const returnToSelect = () => {
  const { selectedTool, setSelectedTool } = useCanvasStore.getState()
  if (selectedTool !== 'select') setSelectedTool('select')
}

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
      const origin = { at: canvas.getPointer(e.nativeEvent) }
      const groups = getWritingMenu()
      if (groups.length > 0) setMenu({ x: e.clientX, y: e.clientY, origin, groups })
      return
    }
    stopTextEditing(canvas)
    returnToSelect()
    const target = canvas.findTarget(e.nativeEvent, false) as fabric.Object | undefined
    if (target && !isSelected(canvas, target)) canvas.setActiveObject(target, e.nativeEvent)
    if (!target) canvas.discardActiveObject(e.nativeEvent)
    canvas.requestRenderAll()

    const { x, y } = canvas.getPointer(e.nativeEvent)
    const at = { x, y }
    // ロックした要素はボード上で選べないため、ここから解除できるようにする
    const locked = target ? null : lockedObjectAt(canvas, at)
    const { layers } = useCanvasStore.getState()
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

  // キーで開くときは、選択を変えずに、選んだ要素のそばに開く。何も選んでいなければ、ボードの中央に開く
  useMenuKey(() => {
    if (!canvas || isPointerActionActive(canvas)) return
    returnToSelect()
    revealSelection()
    const rect = getSelectionRect(canvas) ?? undefined
    const board = canvas.getElement().getBoundingClientRect()
    const { left, right, top, bottom } = rect ?? board
    const [x, y] = [(left + right) / 2, (top + bottom) / 2]
    const center = toScene(canvas, { x: x - board.left, y: y - board.top })
    const offset = rect ? PASTE_OFFSET : 0
    const origin = { at: { x: center.x + offset, y: center.y + offset } }
    setMenu({
      x,
      y,
      rect,
      origin,
      groups: getBoardMenu(false, origin),
    })
  })

  const select = (id: string) => {
    if (id === UNLOCK_ID && menu?.lockedLayerId) {
      useCanvasStore.getState().toggleLayerLock(menu.lockedLayerId)
    } else runCommand(id, menu?.origin)
  }

  return { menu, open, close, select }
}
