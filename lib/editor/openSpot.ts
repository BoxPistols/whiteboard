import type { fabric } from 'fabric'
import { getClearArea } from '../canvas/clearArea'
import { boxToScreen } from '../canvas/viewport'
import { FRAME_TITLE_HEIGHT } from '../frames/frameTitle'
import { isFrame } from '../frames/frames'
import {
  boxCenter,
  getSceneBox,
  moveInScene,
  unionBoxes,
  type SceneBox,
} from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { isTextObject } from '../text/textTypes'

// 同じ場所に重ねて置くときにずらす幅。これより近ければ、同じ場所とみなす
export const SPOT_STEP = 20
// 幅か高さの違いがこの倍率までなら、重ねたときに下のものを見落とす
const SIMILAR_RATIO = 1.5
// 見える所へ寄せたとき、端や道具との間に空ける距離（画面上の px）
const MARGIN = 16

const isNear = (a: Point2D, b: Point2D): boolean => Math.hypot(a.x - b.x, a.y - b.y) < SPOT_STEP

const isSimilar = (a: number, b: number): boolean =>
  Math.max(a, b) <= Math.min(a, b) * SIMILAR_RATIO

// 付箋や文字は、書くと右や下へ伸びて中心がずれるため、左上の位置でも比べる
const isSamePlace = (a: SceneBox, b: SceneBox): boolean =>
  isNear(boxCenter(a), boxCenter(b)) || isNear({ x: a.left, y: a.top }, { x: b.left, y: b.top })

interface Item {
  box: SceneBox
  isFrame: boolean
  isText: boolean
}

const readItem = (obj: fabric.Object): Item => ({
  box: getSceneBox(obj),
  isFrame: isFrame(obj),
  isText: isTextObject(obj),
})

// 重ねて置くと、下のものを見落とすか、読めなくなる所か。
// 文字には塗りが無く、大きさが違っても混ざって読めなくなる
const isSameSpot = (a: Item, b: Item): boolean =>
  a.isFrame === b.isFrame &&
  isSamePlace(a.box, b.box) &&
  ((a.isText && b.isText) ||
    isSimilar(a.box.width, b.box.width) ||
    isSimilar(a.box.height, b.box.height))

const shiftBox = (box: SceneBox, dx: number, dy: number): SceneBox => ({
  ...box,
  left: box.left + dx,
  top: box.top + dy,
})

// 見出しも含めた、画面上の範囲
const getScreenBox = (canvas: fabric.Canvas, roots: fabric.Object[]): SceneBox =>
  unionBoxes(
    roots.map((obj) => {
      const box = boxToScreen(canvas, getSceneBox(obj))
      if (!isFrame(obj)) return box
      return {
        ...box,
        top: box.top - FRAME_TITLE_HEIGHT,
        height: box.height + FRAME_TITLE_HEIGHT,
      }
    })
  )

const slideInto = (start: number, size: number, min: number, max: number): number => {
  if (start >= min && start + size <= max) return 0
  const margin = Math.min(MARGIN, (max - min - size) / 2)
  return start < min ? min + margin - start : max - margin - start - size
}

// 新しく置く要素（まだボードに無いもの）を、画面に収まる大きさなら全体が見えて、
// 似た大きさのものにぴったり重ならない所へ移すための、動かす量。
// フレームは中身の奥に置くため、フレームどうしだけを比べる
export const findOpenShift = (
  canvas: fabric.Canvas,
  roots: fabric.Object[],
  step = SPOT_STEP
): Point2D => {
  if (roots.length === 0) return { x: 0, y: 0 }
  const zoom = canvas.getZoom()
  const area = getClearArea(canvas)
  const box = getScreenBox(canvas, roots)
  const canFit = box.width <= area.right - area.left && box.height <= area.bottom - area.top
  const start = {
    x: canFit ? slideInto(box.left, box.width, area.left, area.right) / zoom : 0,
    y: canFit ? slideInto(box.top, box.height, area.top, area.bottom) / zoom : 0,
  }

  const others = canvas
    .getObjects()
    .filter((o) => o.visible !== false && !o.excludeFromExport)
    .map(readItem)
  const items = roots.map(readItem)
  const isTaken = ({ x, y }: Point2D): boolean =>
    items.some((item) => {
      const moved = { ...item, box: shiftBox(item.box, x, y) }
      return others.some((o) => isSameSpot(o, moved))
    })
  const isInView = ({ x, y }: Point2D): boolean => {
    const { left, top, width, height } = shiftBox(box, x * zoom, y * zoom)
    return (
      left >= area.left &&
      top >= area.top &&
      left + width <= area.right &&
      top + height <= area.bottom
    )
  }
  const walk = (stride: number): Point2D => {
    let spot = start
    while (isTaken(spot)) spot = { x: spot.x + stride, y: spot.y + stride }
    return spot
  }
  // ふだんは右下へずらす。はみ出すときだけ、左上に空きがあればそちらへずらす
  const forward = walk(step)
  if (forward === start || !canFit || isInView(forward)) return forward
  const backward = walk(-step)
  return isInView(backward) ? backward : forward
}

export const moveToOpenSpot = (
  canvas: fabric.Canvas,
  objects: fabric.Object[],
  step?: number
): void => {
  const { x, y } = findOpenShift(canvas, objects, step)
  objects.forEach((obj) => moveInScene(obj, x, y))
}
