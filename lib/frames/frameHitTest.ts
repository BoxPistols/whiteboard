import type { fabric } from 'fabric'
import { internalsOf } from '../canvas/internals'
import { boxToScreen } from '../canvas/viewport'
import { boxContainsBox, getSceneBox, type SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'
import { isOnTitle } from './frameTitle'
import { frameAt, getFrameMembers, isFrame } from './frames'

// 枠線の近く（画面上の px）は、中身のあるフレームでもつかめる
const EDGE_PX = 8
// これより小さい範囲選択は、クリックとみなす（画面上の px）
const CLICK_SIZE_PX = 4

const isNearEdge = (box: SceneBox, p: Point2D): boolean => {
  const right = box.left + box.width
  const bottom = box.top + box.height
  const isWithin =
    p.x >= box.left - EDGE_PX &&
    p.x <= right + EDGE_PX &&
    p.y >= box.top - EDGE_PX &&
    p.y <= bottom + EDGE_PX
  const isDeepInside =
    p.x > box.left + EDGE_PX &&
    p.x < right - EDGE_PX &&
    p.y > box.top + EDGE_PX &&
    p.y < bottom - EDGE_PX
  return isWithin && !isDeepInside
}

// フレームをつかめる場所。中身のあるフレームは、見出しと枠線の近くだけでつかむ
// （内側をドラッグしたときに、中の要素を範囲選択できるようにするため）。
// 選択中のフレームと空のフレームは、内側のどこでもつかめる
export const isFrameHit = (
  canvas: fabric.Canvas,
  frame: fabric.Object,
  pointer: Point2D
): boolean | undefined => {
  if (isOnTitle(canvas, frame, pointer)) return true
  if (canvas.getActiveObjects().includes(frame)) return undefined
  if (getFrameMembers(canvas, useCanvasStore.getState().layers, frame).length === 0) {
    return undefined
  }
  return isNearEdge(boxToScreen(canvas, getSceneBox(frame)), pointer)
}

const marqueeBox = (canvas: fabric.Canvas): SceneBox | null => {
  const selector = internalsOf(canvas)._groupSelector
  if (!selector) return null
  const { ex, ey, left, top } = selector
  return {
    left: Math.min(ex, ex + left),
    top: Math.min(ey, ey + top),
    width: Math.abs(left),
    height: Math.abs(top),
  }
}

// 範囲選択の対象を絞る。フレームは全体が囲まれたときだけ選び、その中身は一緒に動くため外す。
// ドラッグしていないとき（何もない場所のクリック）は、その場所のフレームを選ぶ
export const pickMarqueeTargets = (
  canvas: fabric.Canvas,
  objects: fabric.Object[]
): fabric.Object[] => {
  const box = marqueeBox(canvas)
  if (!box) return []
  if (Math.max(box.width, box.height) * canvas.getZoom() < CLICK_SIZE_PX) {
    const frame = frameAt(canvas, { x: box.left, y: box.top })
    return frame?.selectable && objects.includes(frame) ? [frame] : []
  }
  const frames = objects.filter((o) => isFrame(o) && boxContainsBox(box, getSceneBox(o)))
  const { layers } = useCanvasStore.getState()
  const covered = new Set(frames.flatMap((f) => getFrameMembers(canvas, layers, f)))
  return objects.filter((o) => (isFrame(o) ? frames.includes(o) : !covered.has(o)))
}
