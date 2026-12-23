import { fabric } from 'fabric'
import { parseRgba, hexToRgb } from '../colorUtils'
import { setPolygonSize } from '../geometry/polygon'
import type { ShapeLabel } from './labelTypes'

export const LABEL_FONT_FAMILY = 'Arial'
export const LABEL_FONT_SIZE = 16
export const LABEL_LINE_HEIGHT = 1.3
export const TEXT_ON_LIGHT = '#000000'
export const TEXT_ON_DARK = '#ffffff'

const SHAPE_PADDING = 10
const STICKY_PADDING = 16
const LUMINANCE_THRESHOLD = 0.5
const DEFAULT_SURFACE = '#ffffff'
const LABEL_TYPES = new Set(['rect', 'ellipse', 'circle', 'polygon'])

type LabelledObject = fabric.Object & { data: { label: ShapeLabel } }

// 文字を置ける範囲。図形の輪郭に内接する長方形を、図形の中心からの相対位置で表す
export interface LabelBox {
  width: number
  height: number
  offsetY: number
  // 文字の高さから、それを収める図形の高さを求める係数と余白
  heightRatio: number
  padding: number
}

export const canHaveLabel = (obj: fabric.Object | null | undefined): obj is fabric.Object =>
  !!obj && LABEL_TYPES.has(obj.type ?? '') && obj.data?.type !== 'frame'

export const hasLabelText = (obj: fabric.Object | null | undefined): obj is LabelledObject =>
  !!obj?.data?.label?.text

export const isSticky = (obj: fabric.Object | null | undefined): boolean =>
  obj?.data?.type === 'sticky'

export const createLabel = (obj: fabric.Object, patch: Partial<ShapeLabel> = {}): ShapeLabel => ({
  text: '',
  fontSize: LABEL_FONT_SIZE,
  align: isSticky(obj) ? 'left' : 'center',
  ...(isSticky(obj) && { isTop: true }),
  ...obj.data?.label,
  ...patch,
})

const labelRatios = (obj: fabric.Object): { w: number; h: number; shift: number } => {
  if (obj.type === 'ellipse' || obj.type === 'circle') return { w: 0.7071, h: 0.7071, shift: 0 }
  if (obj.data?.type === 'diamond') return { w: 0.5, h: 0.5, shift: 0 }
  // 頂点が上の三角形は、下半分に内接する長方形を使う
  if (obj.data?.type === 'triangle') return { w: 0.5, h: 0.5, shift: 0.25 }
  return { w: 1, h: 1, shift: 0 }
}

export const getLabelBox = (obj: fabric.Object): LabelBox => {
  const width = (obj.width ?? 0) * Math.abs(obj.scaleX ?? 1)
  const height = (obj.height ?? 0) * Math.abs(obj.scaleY ?? 1)
  const { w, h, shift } = labelRatios(obj)
  // 内接長方形はもともと輪郭から離れているため、余白は長方形のときだけ大きく取る
  const padding = isSticky(obj) ? STICKY_PADDING : w === 1 ? SHAPE_PADDING : 2
  return {
    width: Math.max(1, width * w - padding * 2),
    height: Math.max(1, height * h - padding * 2),
    offsetY: height * shift,
    heightRatio: h,
    padding,
  }
}

const toRgba = (color: unknown): { r: number; g: number; b: number; a: number } | null => {
  if (typeof color !== 'string' || !color || color === 'transparent') return null
  if (color.startsWith('rgb')) return parseRgba(color)
  const rgb = hexToRgb(color)
  return rgb ? { ...rgb, a: 1 } : null
}

// 半透明の塗りは、背景と重ねた見た目の色で明暗を判断する
export const pickReadableTextColor = (fill: unknown, surface: unknown): string => {
  const base = toRgba(surface) ?? toRgba(DEFAULT_SURFACE)!
  const top = toRgba(fill)
  const mix = (a: number, b: number) => (top ? a * top.a + b * (1 - top.a) : b)
  const r = mix(top?.r ?? 0, base.r)
  const g = mix(top?.g ?? 0, base.g)
  const b = mix(top?.b ?? 0, base.b)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance < LUMINANCE_THRESHOLD ? TEXT_ON_DARK : TEXT_ON_LIGHT
}

export const resolveLabelFill = (obj: fabric.Object): string =>
  obj.data?.label?.fill ?? pickReadableTextColor(obj.fill, obj.canvas?.backgroundColor)

export const labelTextOptions = (
  obj: fabric.Object,
  label: Partial<ShapeLabel>
): fabric.ITextboxOptions => {
  // 読み込んだデータに書式が欠けていても描けるよう、既定の書式で補う
  const { fontSize, align, bold } = createLabel(obj, label)
  return {
    width: getLabelBox(obj).width,
    fontSize,
    fontFamily: LABEL_FONT_FAMILY,
    fontWeight: bold ? 'bold' : 'normal',
    textAlign: align,
    lineHeight: LABEL_LINE_HEIGHT,
    fill: resolveLabelFill(obj),
    originX: 'center',
    originY: 'center',
    splitByGrapheme: true,
  }
}

interface LayoutCache {
  key: string
  textbox: fabric.Textbox
}
const layouts = new WeakMap<fabric.Object, LayoutCache>()

// 折り返しの計算は重いため、文字・書式・幅が変わったときだけやり直す
const layoutLabel = (obj: LabelledObject): fabric.Textbox => {
  const { label } = obj.data
  const options = labelTextOptions(obj, label)
  const key = JSON.stringify([label.text, options])
  const cached = layouts.get(obj)
  if (cached?.key === key) return cached.textbox
  const textbox = new fabric.Textbox(label.text, options)
  layouts.set(obj, { key, textbox })
  return textbox
}

// 文字の中心位置（図形の中心からの相対座標、図形自身の拡大率は掛けない）
export const getLabelCenterY = (obj: fabric.Object, textHeight: number): number => {
  const box = getLabelBox(obj)
  if (!obj.data?.label?.isTop) return box.offsetY
  return box.offsetY - box.height / 2 + textHeight / 2
}

// 編集中は、同じ場所に置いた入力欄と二重に見えないよう図形側の文字を描かない
const hiddenOwners = new WeakSet<fabric.Object>()
export const setLabelHidden = (obj: fabric.Object, hidden: boolean): void => {
  if (hidden) hiddenOwners.add(obj)
  else hiddenOwners.delete(obj)
  markDirty(obj)
}

// 描画キャッシュを持つ親グループまで、描き直しの印を付ける
export const markDirty = (obj: fabric.Object): void => {
  let current: fabric.Object | undefined = obj
  while (current) {
    current.dirty = true
    current = current.group
  }
}

interface RenderInternals {
  _render: (ctx: CanvasRenderingContext2D) => void
  _removeShadow: (ctx: CanvasRenderingContext2D) => void
  _toSVG: (reviver?: (markup: string) => string) => string[]
}
const internals = (obj: fabric.Object) => obj as unknown as RenderInternals

// 図形の拡大率や反転が、文字に掛からないよう打ち消す倍率
const getInverseScale = (obj: fabric.Object): { x: number; y: number } => ({
  x: 1 / ((obj.scaleX || 1) * (obj.flipX ? -1 : 1)),
  y: 1 / ((obj.scaleY || 1) * (obj.flipY ? -1 : 1)),
})

const renderLabel = (obj: fabric.Object, ctx: CanvasRenderingContext2D): void => {
  if (!hasLabelText(obj) || hiddenOwners.has(obj)) return
  const textbox = layoutLabel(obj)
  const { x, y } = getInverseScale(obj)
  ctx.save()
  internals(obj)._removeShadow(ctx)
  ctx.scale(x, y)
  ctx.translate(0, getLabelCenterY(obj, textbox.height ?? 0))
  internals(textbox)._render(ctx)
  ctx.restore()
}

const labelToSvg = (obj: fabric.Object): string[] => {
  if (!hasLabelText(obj) || hiddenOwners.has(obj)) return []
  const textbox = layoutLabel(obj)
  const { x, y } = getInverseScale(obj)
  textbox.set({ left: 0, top: getLabelCenterY(obj, textbox.height ?? 0) })
  return [`<g transform="scale(${x} ${y})">`, textbox.toSVG(), '</g>']
}

let isInstalled = false

// 図形の描画に続けて、その図形が持つ文字を描くようにする（アプリ起動時に一度だけ呼ぶ）
export const installLabelRendering = (): void => {
  if (isInstalled) return
  isInstalled = true
  ;[fabric.Rect, fabric.Ellipse, fabric.Circle, fabric.Polygon].forEach((shape) => {
    const proto = shape.prototype as unknown as RenderInternals & fabric.Object
    const { _render: render, _toSVG: toSVG } = proto
    proto._render = function (this: fabric.Object, ctx) {
      render.call(this, ctx)
      renderLabel(this, ctx)
    }
    proto._toSVG = function (this: fabric.Object, reviver) {
      return [...toSVG.call(this, reviver), ...labelToSvg(this)]
    }
  })
  const textProto = fabric.IText.prototype as fabric.IText
  const originalRender = textProto.render
  textProto.render = function (this: fabric.IText, ctx) {
    if (!hiddenOwners.has(this)) originalRender.call(this, ctx)
  }
}

// 文字を収めるのに必要な図形の高さ（拡大率を掛けた後の値）
export const getRequiredHeight = (obj: fabric.Object, textHeight?: number): number => {
  if (!hasLabelText(obj) && textHeight === undefined) return 0
  const { heightRatio, padding } = getLabelBox(obj)
  const height = textHeight ?? layoutLabel(obj as LabelledObject).height ?? 0
  return Math.ceil((height + padding * 2) / heightRatio)
}

// 文字がはみ出さないよう図形の高さを合わせる。上端は動かさず、手で決めた高さより小さくはしない
export const fitLabel = (obj: fabric.Object, textHeight?: number): boolean => {
  if (!obj.data || !canHaveLabel(obj)) return false
  const current = (obj.height ?? 0) * Math.abs(obj.scaleY ?? 1)
  const minimum = obj.data.minHeight ?? current
  const next = Math.max(minimum, getRequiredHeight(obj, textHeight))
  if (Math.abs(next - current) < 0.5) return false
  // 広げる前の高さを控えておき、文字が減ったら戻せるようにする
  if (obj.data.minHeight === undefined) obj.data.minHeight = current
  const topLeft = obj.translateToOriginPoint(obj.getCenterPoint(), 'left', 'top')
  if (obj.type === 'ellipse') (obj as fabric.Ellipse).set({ ry: next / 2, scaleY: 1 })
  else if (obj.type === 'rect') obj.set({ height: next, scaleY: 1 })
  else if (obj.type === 'polygon') {
    setPolygonSize(obj, (obj.width ?? 0) * Math.abs(obj.scaleX ?? 1), next)
  } else obj.set({ scaleY: next / Math.max(1, obj.height ?? 1) })
  obj.setPositionByOrigin(topLeft, 'left', 'top')
  obj.setCoords()
  markDirty(obj)
  return true
}

export const setLabel = (obj: fabric.Object, patch: Partial<ShapeLabel>): void => {
  obj.data = { ...obj.data, label: createLabel(obj, patch) }
  fitLabel(obj)
  markDirty(obj)
}
