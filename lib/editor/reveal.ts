import type { fabric } from 'fabric'
import { boxToScreen, getVisibleBox, panBy } from '../canvas/viewport'
import { boxesOverlap, getSceneBox, type SceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'

// 動かした後に、端や道具との間に空ける距離
const MARGIN = 16
const EDGE_SELECTOR = '[data-overlay="top"], [data-overlay="bottom"]'
const FLOAT_SELECTOR = '[data-overlay="float"]'

interface ClearArea {
  left: number
  top: number
  right: number
  bottom: number
}

// 上に浮かせた道具のうち、上下の端に付けたもの（data-overlay="top" か "bottom"）に隠れていない範囲。
// キャンバスの左上から測った、画面上の位置で表す
export const getClearArea = (canvas: fabric.Canvas): ClearArea => {
  const board = canvas.getElement().getBoundingClientRect()
  const area = { left: 0, top: 0, right: canvas.getWidth(), bottom: canvas.getHeight() }
  document.querySelectorAll<HTMLElement>(EDGE_SELECTOR).forEach((el) => {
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

// 小窓（data-overlay="float"）は端に付いていないため、その上・左・右に残る場所のうち、
// box が入るものを挙げる。小窓が無いか、どこにも入らなければ、小窓は数えない
const getRooms = (canvas: fabric.Canvas, box: SceneBox): ClearArea[] => {
  const area = getClearArea(canvas)
  const covers = [...document.querySelectorAll(FLOAT_SELECTOR)].map((el) =>
    el.getBoundingClientRect()
  )
  if (covers.length === 0) return [area]
  const board = canvas.getElement().getBoundingClientRect()
  const top = Math.min(...covers.map((c) => c.top)) - board.top
  const left = Math.min(...covers.map((c) => c.left)) - board.left
  const right = Math.max(...covers.map((c) => c.right)) - board.left
  const rooms = [
    { ...area, bottom: Math.min(area.bottom, top) },
    { ...area, right: Math.min(area.right, left) },
    { ...area, left: Math.max(area.left, right) },
  ].filter((r) => r.right - r.left >= box.width && r.bottom - r.top >= box.height)
  return rooms.length > 0 ? rooms : [area]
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
  const screenBox = boxToScreen(canvas, box)
  const { left, top, width, height } = screenBox
  const [{ dx, dy }] = getRooms(canvas, screenBox)
    .map((room) => ({
      dx: shiftInto(left, left + width, room.left, room.right),
      dy: shiftInto(top, top + height, room.top, room.bottom),
    }))
    .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))
  if (dx || dy) panBy(canvas, dx, dy)
}

// 選択中の要素が、いま画面に入っているか（一部だけでもよい）
export const isSelectionInView = (): boolean => {
  const canvas = useCanvasStore.getState().fabricCanvas
  const target = getActiveTarget(canvas)
  return !!canvas && !!target && boxesOverlap(getSceneBox(target), getVisibleBox(canvas))
}

export const revealSelection = (): void => {
  const canvas = useCanvasStore.getState().fabricCanvas
  const target = getActiveTarget(canvas)
  if (canvas && target) revealBox(canvas, getSceneBox(target))
}
