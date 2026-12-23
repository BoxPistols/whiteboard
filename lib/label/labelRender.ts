import { fabric } from 'fabric'
import { CLIP_EXTENT, clipOutside } from '../canvas/paint'
import { isLinearObject, type Point2D } from '../geometry/linear'
import { getLineLabelArea, getLineLabelCorners } from './lineLabel'
import { getLabelCenterY, hasLabelText, isLabelInEditor, layoutLabel } from './shapeLabel'

interface CacheSize {
  width: number
  height: number
  zoomX: number
  zoomY: number
}

interface RenderInternals {
  _render: (ctx: CanvasRenderingContext2D) => void
  _removeShadow: (ctx: CanvasRenderingContext2D) => void
  _toSVG: (reviver?: (markup: string) => string) => string[]
  _getCacheCanvasDimensions: () => CacheSize
}
const internals = (obj: fabric.Object) => obj as unknown as RenderInternals

type Matrix = [number, number, number, number, number, number]

// ボード全体の座標を、要素自身の座標（中心が原点）へ変換する行列
const toLocalMatrix = (obj: fabric.Object): number[] =>
  fabric.util.invertTransform(obj.calcTransformMatrix() as number[])

const toLocalPoints = (obj: fabric.Object, points: Point2D[]): Point2D[] => {
  const matrix = toLocalMatrix(obj)
  return points.map((p) => fabric.util.transformPoint(new fabric.Point(p.x, p.y), matrix))
}

// 文字の中心と向きを、要素自身の座標で表す行列。
// 図形の中の文字は、図形と一緒に傾くが、拡大と反転は受けない。線の上の文字は、いつも水平に描く
const getTextMatrix = (obj: fabric.Object, textHeight: number): Matrix => {
  const area = isLinearObject(obj) ? getLineLabelArea(obj) : null
  if (area) {
    const { center, scale } = area
    const placed = [scale, 0, 0, scale, center.x, center.y]
    return fabric.util.multiplyTransformMatrices(toLocalMatrix(obj), placed) as Matrix
  }
  const y = 1 / ((obj.scaleY || 1) * (obj.flipY ? -1 : 1))
  return [
    1 / ((obj.scaleX || 1) * (obj.flipX ? -1 : 1)),
    0,
    0,
    y,
    0,
    getLabelCenterY(obj, textHeight) * y,
  ]
}

const getTextLayout = (obj: fabric.Object): { textbox: fabric.Textbox; matrix: Matrix } | null => {
  if (!hasLabelText(obj) || isLabelInEditor(obj)) return null
  const textbox = layoutLabel(obj)
  return { textbox, matrix: getTextMatrix(obj, textbox.height ?? 0) }
}

const renderLabel = (obj: fabric.Object, ctx: CanvasRenderingContext2D): void => {
  const layout = getTextLayout(obj)
  if (!layout) return
  ctx.save()
  internals(obj)._removeShadow(ctx)
  ctx.transform(...layout.matrix)
  internals(layout.textbox)._render(ctx)
  ctx.restore()
}

const labelToSvg = (obj: fabric.Object): string[] => {
  // グループの中で隠した要素も、fabric は見えない印を付けて書き出す。文字は書き出さない
  const layout = obj.visible === false ? null : getTextLayout(obj)
  if (!layout) return []
  layout.textbox.set({ left: 0, top: 0 })
  return [
    `<g opacity="${obj.opacity ?? 1}" transform="matrix(${layout.matrix.join(' ')})">`,
    layout.textbox.toSVG(),
    '</g>',
  ]
}

// 線のうち、文字の後ろになって描かない範囲（線自身の座標での四隅）
const getGap = (obj: fabric.Object): Point2D[] | null =>
  getLineLabelArea(obj)?.isOnLine ? toLocalPoints(obj, getLineLabelCorners(obj)) : null

let gapCount = 0

// 切り抜きの範囲は、外側の大きな四角から、文字の所だけを除いたもの
const cutSvg = (markup: string[], gap: Point2D[]): string[] => {
  const id = `line-gap-${gapCount++}`
  const outer = `M${-CLIP_EXTENT} ${-CLIP_EXTENT}H${CLIP_EXTENT}V${CLIP_EXTENT}H${-CLIP_EXTENT}Z`
  const inner = `M${gap.map((p) => `${p.x} ${p.y}`).join('L')}Z`
  return [
    `<clipPath id="${id}"><path clip-rule="evenodd" d="${outer}${inner}"/></clipPath>`,
    `<g clip-path="url(#${id})">`,
    ...markup,
    '</g>',
  ]
}

const isLabelOnScreen = (obj: fabric.Object): boolean => {
  const { tl, br } = obj.canvas?.vptCoords ?? {}
  const corners = getLineLabelCorners(obj)
  if (!tl || !br || corners.length === 0) return false
  const isOutside = (key: 'x' | 'y') =>
    corners.every((p) => p[key] < tl[key]) || corners.every((p) => p[key] > br[key])
  return !isOutside('x') && !isOutside('y')
}

const installOnShape = (shape: { prototype: fabric.Object }): void => {
  const proto = internals(shape.prototype)
  const { _render: render, _toSVG: toSvg } = proto
  proto._render = function (this: fabric.Object, ctx) {
    render.call(this, ctx)
    renderLabel(this, ctx)
  }
  proto._toSVG = function (this: fabric.Object, reviver) {
    return [...toSvg.call(this, reviver), ...labelToSvg(this)]
  }
}

const installOnLine = (line: { prototype: fabric.Object }): void => {
  const proto = internals(line.prototype)
  const { _render: render, _toSVG: toSvg } = proto
  const { isOnScreen } = line.prototype
  proto._render = function (this: fabric.Object, ctx) {
    const gap = getGap(this)
    if (gap) {
      ctx.save()
      clipOutside(ctx, gap)
      render.call(this, ctx)
      ctx.restore()
    } else render.call(this, ctx)
    renderLabel(this, ctx)
  }
  proto._toSVG = function (this: fabric.Object, reviver) {
    const markup = toSvg.call(this, reviver)
    const gap = getGap(this)
    return [...(gap ? cutSvg(markup, gap) : markup), ...labelToSvg(this)]
  }
  // 線が画面の外に出ても、文字が見えている間は描く
  line.prototype.isOnScreen = function (this: fabric.Object, calculate) {
    return isOnScreen.call(this, calculate) || isLabelOnScreen(this)
  }
}

// 線の上の文字がある要素を、最後に下描きしたときの傾き
const drawnAngles = new WeakMap<fabric.Object, number>()

// 半透明の要素は、いったん下描き（キャッシュ）に描いてから薄くする。
// 線の上の文字は、要素からはみ出し、要素が傾くと向きも変わるため、それに合わせて下描きを作り直す
const installOnCache = (): void => {
  const proto = internals(fabric.Object.prototype)
  const { _getCacheCanvasDimensions: getSize } = proto
  proto._getCacheCanvasDimensions = function (this: fabric.Object) {
    const size = getSize.call(this)
    const corners = getLineLabelCorners(this)
    if (corners.length === 0) return size
    const angle = this.angle ?? 0
    if (drawnAngles.get(this) !== angle) {
      drawnAngles.set(this, angle)
      this.dirty = true
    }
    const points = toLocalPoints(this, corners)
    const reachX = Math.max(...points.map((p) => Math.abs(p.x)))
    const reachY = Math.max(...points.map((p) => Math.abs(p.y)))
    return {
      ...size,
      width: Math.max(size.width, reachX * 2 * size.zoomX),
      height: Math.max(size.height, reachY * 2 * size.zoomY),
    }
  }
}

let isInstalled = false

// 図形や線の描画に続けて、その要素が持つ文字を描くようにする（アプリ起動時に一度だけ呼ぶ）
export const installLabelRendering = (): void => {
  if (isInstalled) return
  isInstalled = true
  ;[fabric.Rect, fabric.Ellipse, fabric.Circle, fabric.Polygon].forEach(installOnShape)
  ;[fabric.Line, fabric.Path].forEach(installOnLine)
  installOnCache()

  const textProto = fabric.IText.prototype as fabric.IText
  const { render } = textProto
  textProto.render = function (this: fabric.IText, ctx) {
    if (!isLabelInEditor(this)) render.call(this, ctx)
  }
}
