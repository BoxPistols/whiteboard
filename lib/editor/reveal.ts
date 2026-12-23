import type { fabric } from 'fabric'
import { boxToScreen, panBy } from '../canvas/viewport'
import { getSceneBox, type SceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'

// 動かした後に、端や道具との間に空ける距離
const MARGIN = 16

export interface ClearArea {
  left: number
  top: number
  right: number
  bottom: number
}

// 端末のキーボードにも、上に浮かせた道具（data-overlay="top" か "bottom" を付けたもの）にも
// 隠れていない範囲。キャンバスの左上から測った、画面上の位置で表す
export const getClearArea = (canvas: fabric.Canvas): ClearArea => {
  const board = canvas.getElement().getBoundingClientRect()
  const area = { left: 0, top: 0, right: canvas.getWidth(), bottom: canvas.getHeight() }
  const viewport = window.visualViewport
  if (viewport) {
    area.top = Math.max(area.top, viewport.offsetTop - board.top)
    area.bottom = Math.min(area.bottom, viewport.offsetTop + viewport.height - board.top)
  }
  document.querySelectorAll<HTMLElement>('[data-overlay]').forEach((el) => {
    const box = el.getBoundingClientRect()
    // 開いているパネルの上にある道具は、ボードを隠していない
    if (box.height === 0 || box.right <= board.left || box.left >= board.right) return
    if (el.dataset.overlay === 'top') {
      area.top = Math.max(area.top, box.bottom - board.top)
    } else {
      area.bottom = Math.min(area.bottom, box.top - board.top)
    }
  })
  return area
}

// start〜end を min〜max の中へ入れるために動かす量。
// 見ていた場所を見失わないよう、隠れている分だけ動かす。
// 遠くにあるものは、端に出すと見つけにくいため、真ん中に出す
const shiftInto = (start: number, end: number, min: number, max: number): number => {
  const isVisible = start >= min && end <= max
  const isTooLarge = end - start > max - min && start < max && end > min
  if (isVisible || isTooLarge) return 0
  const shift = start < min ? min + MARGIN - start : max - MARGIN - end
  return Math.abs(shift) > (max - min) / 2 ? (min + max - start - end) / 2 : shift
}

// 範囲が画面の外や道具の下に隠れていたら、見える所まで画面を動かす（拡大率は変えない）
export const revealBox = (canvas: fabric.Canvas, box: SceneBox): void => {
  const area = getClearArea(canvas)
  const { left, top, width, height } = boxToScreen(canvas, box)
  const dx = shiftInto(left, left + width, area.left, area.right)
  const dy = shiftInto(top, top + height, area.top, area.bottom)
  if (dx || dy) panBy(canvas, dx, dy)
}

export const revealSelection = (): void => {
  const canvas = useCanvasStore.getState().fabricCanvas
  const target = getActiveTarget(canvas)
  if (canvas && target) revealBox(canvas, getSceneBox(target))
}
