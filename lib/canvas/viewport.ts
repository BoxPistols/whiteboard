import type { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'
import { boxCenter, boxesOverlap, getSceneBox, type SceneBox } from '../geometry/absolute'

// ズーム率の下限/上限（%）
export const MIN_ZOOM = 2
export const MAX_ZOOM = 800
// ボタンとキー操作で切り替える段階（%）
export const ZOOM_STEPS = [2, 5, 10, 25, 50, 75, 100, 150, 200, 400, 800]

const FIT_MARGIN = 64
const WHEEL_STEP_LIMIT = 20
const WHEEL_SPEED = 0.01
const STEP_EPSILON = 0.5

type Vpt = [number, number, number, number, number, number]
const IDENTITY: Vpt = [1, 0, 0, 1, 0, 0]

const vptOf = (canvas: fabric.StaticCanvas): number[] => canvas.viewportTransform ?? IDENTITY

export const clampZoom = (percent: number): number =>
  Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, percent))

export const toScreen = (canvas: fabric.StaticCanvas, p: Point2D): Point2D => {
  const v = vptOf(canvas)
  return { x: p.x * v[0] + v[4], y: p.y * v[3] + v[5] }
}

export const toScene = (canvas: fabric.StaticCanvas, p: Point2D): Point2D => {
  const v = vptOf(canvas)
  return { x: (p.x - v[4]) / v[0], y: (p.y - v[5]) / v[3] }
}

// 画面の位置が、見えているボードの上なら、ボードの座標で返す
export const scenePointAt = (canvas: fabric.Canvas, { x, y }: Point2D): Point2D | null => {
  const { left, right, top, bottom } = canvas.getSelectionElement().getBoundingClientRect()
  const isInside = x >= left && x < right && y >= top && y < bottom
  return isInside ? toScene(canvas, { x: x - left, y: y - top }) : null
}

export const boxToScreen = (canvas: fabric.StaticCanvas, box: SceneBox): SceneBox => {
  const { x, y } = toScreen(canvas, { x: box.left, y: box.top })
  const zoom = canvas.getZoom()
  return { left: x, top: y, width: box.width * zoom, height: box.height * zoom }
}

export const getViewCenter = (canvas: fabric.StaticCanvas): Point2D =>
  toScene(canvas, { x: canvas.getWidth() / 2, y: canvas.getHeight() / 2 })

export const getVisibleBox = (canvas: fabric.StaticCanvas): SceneBox => {
  const zoom = canvas.getZoom()
  const { x, y } = toScene(canvas, { x: 0, y: 0 })
  return { left: x, top: y, width: canvas.getWidth() / zoom, height: canvas.getHeight() / zoom }
}

export const panBy = (canvas: fabric.StaticCanvas, dx: number, dy: number): void => {
  const v = vptOf(canvas)
  canvas.setViewportTransform([v[0], v[1], v[2], v[3], v[4] + dx, v[5] + dy])
}

// 画面上の point を動かさずに拡大率（%）を変える
export const zoomAt = (canvas: fabric.StaticCanvas, point: Point2D, percent: number): number => {
  const zoom = clampZoom(percent) / 100
  const scene = toScene(canvas, point)
  canvas.setViewportTransform([
    zoom,
    0,
    0,
    zoom,
    point.x - scene.x * zoom,
    point.y - scene.y * zoom,
  ])
  return zoom * 100
}

// ホイールとピンチの拡大率。マウスの1目盛りとトラックパッドの細かい入力を同じ感覚にそろえる
export const zoomFromWheel = (percent: number, deltaY: number): number => {
  const delta = Math.max(-WHEEL_STEP_LIMIT, Math.min(WHEEL_STEP_LIMIT, deltaY))
  return clampZoom(percent * Math.exp(-delta * WHEEL_SPEED))
}

export const nextZoomStep = (percent: number, direction: 1 | -1): number => {
  const steps = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse()
  return steps.find((s) => (s - percent) * direction > STEP_EPSILON) ?? steps[steps.length - 1]
}

// 指定した位置が画面の中央に来るように、移動・拡大する
export const centerOn = (canvas: fabric.StaticCanvas, point: Point2D, percent: number): void => {
  const zoom = clampZoom(percent) / 100
  canvas.setViewportTransform([
    zoom,
    0,
    0,
    zoom,
    canvas.getWidth() / 2 - point.x * zoom,
    canvas.getHeight() / 2 - point.y * zoom,
  ])
}

// 範囲全体が画面の中央に収まるよう移動・拡大する。小さな範囲は maxPercent 以上には拡大しない
export const fitToBox = (
  canvas: fabric.StaticCanvas,
  box: SceneBox,
  maxPercent: number
): number => {
  const width = canvas.getWidth()
  const height = canvas.getHeight()
  const margin = Math.min(FIT_MARGIN, width / 6, height / 6)
  const scale = Math.min(
    (width - margin * 2) / Math.max(1, box.width),
    (height - margin * 2) / Math.max(1, box.height)
  )
  const percent = clampZoom(Math.min(maxPercent, scale * 100))
  centerOn(canvas, boxCenter(box), percent)
  return percent
}

// ボードに置いたものが、1つも画面に入っていないか（何も置いていなければ false）
export const isContentOutOfView = (canvas: fabric.StaticCanvas): boolean => {
  const view = getVisibleBox(canvas)
  const objects = canvas.getObjects().filter((o) => o.visible !== false && !o.excludeFromExport)
  return objects.length > 0 && !objects.some((o) => boxesOverlap(getSceneBox(o), view))
}
