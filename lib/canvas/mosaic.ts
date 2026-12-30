import { fabric } from 'fabric'
import { getDimming } from './renderHooks'

// モザイク。下に描かれているものを読み取り、ます目ごとの平均の色で塗りつぶす四角。
// 画面の描画も、画像の書き出しも同じ道筋を通るため、どちらにも同じように掛かる

export const DEFAULT_MOSAIC_SIZE = 16
export const MIN_MOSAIC_SIZE = 4
export const MAX_MOSAIC_SIZE = 200
// 下の内容を読み取れないとき（SVG など）に、代わりに塗る色
export const MOSAIC_FILL = '#9a9a9a'

// ます目1つを、縦横この数の点で読み取り、半分ずつ縮めて平均にする（2の累乗）
const SAMPLES = 8
// 大きく広げても重くならないよう、これより細かくは分けない
const MAX_CELLS = 256
// 半透明のます目を重ねて塗り、下が透けないようにする回数
const SOLIDIFY_COUNT = 8

export const isMosaic = (obj: fabric.Object | null | undefined): boolean =>
  obj?.data?.type === 'mosaic'

// 読み込んだデータの値が壊れていても、描けるようにする
export const getMosaicSize = (obj: fabric.Object): number => {
  const size = obj.data?.mosaicSize
  if (typeof size !== 'number' || !Number.isFinite(size)) return DEFAULT_MOSAIC_SIZE
  return Math.min(MAX_MOSAIC_SIZE, Math.max(MIN_MOSAIC_SIZE, size))
}

export const countCells = (length: number, size: number): number =>
  Math.min(MAX_CELLS, Math.max(1, Math.round(length / size)))

const createLayer = (width: number, height: number): CanvasRenderingContext2D | null => {
  const element = fabric.util.createCanvasElement()
  element.width = width
  element.height = height
  return element.getContext('2d')
}

const halve = (source: CanvasRenderingContext2D): CanvasRenderingContext2D | null => {
  const { width, height } = source.canvas
  const half = createLayer(width / 2, height / 2)
  half?.drawImage(source.canvas, 0, 0, width / 2, height / 2)
  return half
}

// いま描いてある内容の、ます目ごとの平均の色。1ますを1画素で返す
const readCells = (
  obj: fabric.Object,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): HTMLCanvasElement | null => {
  const size = getMosaicSize(obj)
  const { scaleX = 1, scaleY = 1 } = obj
  const columns = countCells(width * Math.abs(scaleX), size)
  const rows = countCells(height * Math.abs(scaleY), size)
  let layer = createLayer(columns * SAMPLES, rows * SAMPLES)
  if (!layer) return null
  layer.imageSmoothingQuality = 'high'
  layer.scale((columns * SAMPLES) / width, (rows * SAMPLES) / height)
  layer.translate(width / 2, height / 2)
  const { a, b, c, d, e, f } = ctx.getTransform().inverse()
  layer.transform(a, b, c, d, e, f)
  layer.drawImage(ctx.canvas, 0, 0)
  for (let samples = SAMPLES; samples > 1 && layer; samples /= 2) layer = halve(layer)
  for (let i = 0; i < SOLIDIFY_COUNT; i += 1) layer?.drawImage(layer.canvas, 0, 0)
  return layer?.canvas ?? null
}

const tracePath = (
  ctx: CanvasRenderingContext2D,
  { rx = 0 }: fabric.Rect,
  width: number,
  height: number
) => {
  const radius = Math.max(0, Math.min(rx, width / 2, height / 2))
  ctx.beginPath()
  ctx.roundRect(-width / 2, -height / 2, width, height, radius)
}

// グループなどの下描き（キャッシュ）に描いているか。その外側の内容は読み取れない
const isOnCache = ({ group }: fabric.Object): boolean =>
  !!(group as { isOnACache?: () => boolean } | undefined)?.isOnACache?.()

const renderMosaic = (obj: fabric.Rect, ctx: CanvasRenderingContext2D): void => {
  const { width = 0, height = 0 } = obj
  if (width <= 0 || height <= 0) return
  const cells = readCells(obj, ctx, width, height)
  ctx.save()
  // 透けると隠した内容が見えるため、要素の不透明度は使わない
  ctx.globalAlpha = getDimming(obj)
  tracePath(ctx, obj, width, height)
  if (!cells || isOnCache(obj)) {
    ctx.fillStyle = MOSAIC_FILL
    ctx.fill()
  } else {
    // 背景の無い画像で、読み取りからもれた細い線が残らないようにする
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
  }
  if (cells) {
    ctx.clip()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(cells, -width / 2, -height / 2, width, height)
  }
  ctx.restore()
}

interface RectInternals {
  _render: (ctx: CanvasRenderingContext2D) => void
  needsItsOwnCache: () => boolean
}

let isInstalled = false

// installRenderHooks の後に呼ぶ
export const installMosaicRendering = (): void => {
  if (isInstalled) return
  isInstalled = true
  const proto = fabric.Rect.prototype as unknown as RectInternals
  const { _render, needsItsOwnCache } = proto
  proto._render = function (this: fabric.Rect, ctx) {
    if (isMosaic(this)) renderMosaic(this, ctx)
    else _render.call(this, ctx)
  }
  // 別の紙に描くと、下の内容を読み取れない
  proto.needsItsOwnCache = function (this: fabric.Rect) {
    return !isMosaic(this) && needsItsOwnCache.call(this)
  }
}
