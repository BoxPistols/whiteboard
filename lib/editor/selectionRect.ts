import type { fabric } from 'fabric'
import { boxToScreen } from '../canvas/viewport'
import type { AnchorRect } from '../dom/placement'
import type { SceneBox } from '../geometry/absolute'
import { getPaintedBox } from '../label/lineLabel'
import { getActiveTarget } from '../text/editingOwner'

// キャンバスの左上から測った範囲を、画面全体（clientX・clientY）での範囲に直す
export const toClientRect = (canvas: fabric.Canvas, box: SceneBox): AnchorRect => {
  const board = canvas.getElement().getBoundingClientRect()
  const [left, top] = [board.left + box.left, board.top + box.top]
  return { left, top, right: left + box.width, bottom: top + box.height }
}

// 選んでいる要素の、ボードの上に見えている範囲（画面全体での位置）。何も選んでいなければ null
export const getSelectionRect = (canvas: fabric.Canvas): AnchorRect | null => {
  const target = getActiveTarget(canvas)
  if (!target) return null
  const board = canvas.getElement().getBoundingClientRect()
  const rect = toClientRect(canvas, boxToScreen(canvas, getPaintedBox(target)))
  return {
    left: Math.max(rect.left, board.left),
    top: Math.max(rect.top, board.top),
    right: Math.min(rect.right, board.right),
    bottom: Math.min(rect.bottom, board.bottom),
  }
}
