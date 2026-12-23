import type { fabric } from 'fabric'
import type { Hit, Press } from '../canvas/hitTypes'
import { internalsOf } from '../canvas/internals'
import { isTouchedByBox } from '../canvas/marqueeTouch'
import { toScreen } from '../canvas/viewport'
import { isFilled } from '../canvas/visibleLines'
import { boxContainsBox, getSceneBox, type SceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'
import { isOnTitle } from './frameTitle'
import { frameAt, getFrameMembers, isFrame } from './frames'

// 枠線の近く（画面上の px）は、中身のあるフレームでもつかめる
const EDGE_PX = 8
// これより小さい範囲選択は、クリックとみなす（画面上の px）
const CLICK_SIZE_PX = 4

// 塗りに隠れて、その奥にあるものを押せない所
const COVERED: Hit = { distance: Infinity, isCovered: true }

// フレームをつかめる場所。中身のあるフレームは、見出しと枠線の近くだけでつかむ
// （内側をドラッグしたときに、中の要素を範囲選択できるようにするため）。空のフレームは、内側のどこでもつかめる
export const measureFrame = (
  frame: fabric.Object,
  { canvas, point, zoom, slop }: Press
): Hit | null => {
  if (isOnTitle(canvas, frame, toScreen(canvas, point))) return { distance: 0, isCovered: false }
  const box = getSceneBox(frame)
  // 枠線までの距離。内側では負になる
  const outside = Math.max(
    box.left - point.x,
    point.x - box.left - box.width,
    box.top - point.y,
    point.y - box.top - box.height
  )
  const reach = Math.max(EDGE_PX / zoom, slop)
  if (outside > reach) return null
  const isInside = outside <= 0
  if (getFrameMembers(canvas, useCanvasStore.getState().layers, frame).length === 0) {
    return isInside ? { distance: Math.min(box.width, box.height) / 2, isCovered: true } : null
  }
  const isCovered = isInside && isFilled(frame)
  if (outside >= -reach) return { distance: Math.abs(outside), isCovered }
  return isCovered ? COVERED : null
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

// 範囲選択の対象を、見えている所に触れたものに絞る。
// フレームは全体が囲まれたときだけ選び、その中身は一緒に動くため外す。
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
  return objects.filter((o) =>
    isFrame(o) ? frames.includes(o) : !covered.has(o) && isTouchedByBox(o, box)
  )
}
