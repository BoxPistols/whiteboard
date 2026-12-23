import type { fabric } from 'fabric'
import { getSceneBox, type SceneBox } from '../geometry/absolute'
import { isSticky } from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { startTextEditing } from '../text/inlineEditor'
import { createSticky, STICKY_SIZE } from './sticky'

export type StickyDirection = 'left' | 'right' | 'down'

const GAP = 20
// 隣の位置からこの距離までにある付箋は、すでに隣にあるものとして扱う
const SAME_PLACE = 24

const neighborBox = (box: SceneBox, direction: StickyDirection): SceneBox => {
  const size = STICKY_SIZE
  if (direction === 'right') {
    return { left: box.left + box.width + GAP, top: box.top, width: size, height: size }
  }
  if (direction === 'left') {
    return { left: box.left - GAP - size, top: box.top, width: size, height: size }
  }
  return { left: box.left, top: box.top + box.height + GAP, width: size, height: size }
}

// 付箋を続けて書く。隣に付箋があればそこへ移り、無ければ同じ色の付箋を足す
export const writeNextSticky = (
  canvas: fabric.Canvas,
  current: fabric.Object,
  direction: StickyDirection
): void => {
  const place = neighborBox(getSceneBox(current), direction)
  const existing = canvas.getObjects().find((obj) => {
    if (obj === current || !isSticky(obj) || !obj.selectable) return false
    const box = getSceneBox(obj)
    return Math.hypot(box.left - place.left, box.top - place.top) < SAME_PLACE
  })
  if (existing) {
    startTextEditing(canvas, existing)
    return
  }
  const { layers, insertObjects } = useCanvasStore.getState()
  const center = { x: place.left + place.width / 2, y: place.top + place.height / 2 }
  const sticky = createSticky(center, current.data?.stickyColor ?? String(current.fill))
  // 自動で並べるフレームの中では、同じフレームに足す
  const parentId = layers.find((l) => l.objectId === current.data?.id)?.parentId
  const parent = layers.find((l) => l.id === parentId)
  const frame = canvas.getObjects().find((o) => o.data?.id === parent?.objectId)
  insertObjects([sticky], frame?.data?.layout ? { parentId } : {})
  startTextEditing(canvas, sticky)
}
