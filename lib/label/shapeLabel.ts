import { fabric } from 'fabric'
import { parseRgba, hexToRgb } from '../colorUtils'
import { isLinearObject } from '../geometry/linear'
import { setPolygonSize } from '../geometry/polygon'
import type { ShapeLabel } from './labelTypes'
import { measureAutoWidth } from './smartWrap'

export const LABEL_FONT_FAMILY = 'Arial'
export const LABEL_FONT_SIZE = 16
export const LABEL_LINE_HEIGHT = 1.3
export const TEXT_ON_LIGHT = '#000000'
export const TEXT_ON_DARK = '#ffffff'

const SHAPE_PADDING = 10
const STICKY_PADDING = 16
// 図形を手で縮めるときは、文字の上下の余白をここまで詰められる（付箋は詰めない）
const TIGHT_PADDING = 2
const LUMINANCE_THRESHOLD = 0.5
const DEFAULT_SURFACE = '#ffffff'
const LABEL_TYPES = new Set(['rect', 'ellipse', 'circle', 'polygon'])
// 線の上の文字は、この長さ（文字の大きさの何倍か）まで横に伸び、それより長い文は折り返す
const MAX_LINE_LABEL_EM = 12

type LabelledObject = fabric.Object & { data: { label: ShapeLabel } }

export interface TextSize {
  width: number
  height: number
}

// 文字を置ける範囲。図形の輪郭に内接する長方形を、図形の中心からの相対位置で表す
export interface LabelBox {
  width: number
  height: number
  offsetY: number
  // 文字の高さから、それを収める図形の高さを求める係数と余白
  heightRatio: number
  padding: number
}

// フレームは、部品の中にある、フレームだった図形も含めて、中に文字を持たない
const isFrameShape = ({ data }: fabric.Object): boolean => data?.type === 'frame' || !!data?.frame

export const canHaveLabel = (obj: fabric.Object | null | undefined): obj is fabric.Object =>
  !!obj && ((LABEL_TYPES.has(obj.type ?? '') && !isFrameShape(obj)) || isLinearObject(obj))

// 文字の書式を持つか。図形はいつでも持ち、線は文字を書いてから持つ
export const hasLabelStyle = (obj: fabric.Object | null | undefined): obj is fabric.Object =>
  canHaveLabel(obj) && (!!obj.data?.label || !isLinearObject(obj))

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

// 線の上の文字は、線の色ではなくボードの色の上に載る
export const resolveLabelFill = (obj: fabric.Object): string =>
  obj.data?.label?.fill ??
  pickReadableTextColor(isLinearObject(obj) ? null : obj.fill, obj.canvas?.backgroundColor)

export const labelTextOptions = (
  obj: fabric.Object,
  label: Partial<ShapeLabel>
): fabric.ITextboxOptions => {
  // 読み込んだデータに書式が欠けていても描けるよう、既定の書式で補う
  const { fontSize, align, bold } = createLabel(obj, label)
  return {
    width: isLinearObject(obj) ? fontSize * MAX_LINE_LABEL_EM : getLabelBox(obj).width,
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

// 線の上の文字は、書いた長さに合わせて幅を詰める（図形の中の文字は、内側の幅で折り返す）
export const fitLabelWidth = (obj: fabric.Object, textbox: fabric.Textbox): void => {
  if (!isLinearObject(obj)) return
  const limit = (textbox.fontSize ?? LABEL_FONT_SIZE) * MAX_LINE_LABEL_EM
  textbox.set({ width: measureAutoWidth(textbox, limit) })
}

interface LayoutCache {
  key: string
  textbox: fabric.Textbox
}
const layouts = new WeakMap<fabric.Object, LayoutCache>()

// 折り返しの計算は重いため、文字・書式・幅が変わったときだけやり直す
export const layoutLabel = (obj: LabelledObject): fabric.Textbox => {
  const { label } = obj.data
  const options = labelTextOptions(obj, label)
  const key = JSON.stringify([label.text, options])
  const cached = layouts.get(obj)
  if (cached?.key === key) return cached.textbox
  const textbox = new fabric.Textbox(label.text, options)
  fitLabelWidth(obj, textbox)
  layouts.set(obj, { key, textbox })
  return textbox
}

// 文字の中心位置（図形の中心からの相対座標、図形自身の拡大率は掛けない）
export const getLabelCenterY = (obj: fabric.Object, textHeight: number): number => {
  const box = getLabelBox(obj)
  if (!obj.data?.label?.isTop) return box.offsetY
  return box.offsetY - box.height / 2 + textHeight / 2
}

// 描画キャッシュを持つ親グループまで、描き直しの印を付ける
export const markDirty = (obj: fabric.Object): void => {
  let current: fabric.Object | undefined = obj
  while (current) {
    current.dirty = true
    current = current.group
  }
}

// 書いている間だけ、文字の上に重ねる入力欄。二重に見えないよう、その間は要素側の文字を描かない
const labelEditors = new WeakMap<fabric.Object, fabric.Textbox>()

export const setLabelEditor = (obj: fabric.Object, editor: fabric.Textbox | null): void => {
  if (editor) labelEditors.set(obj, editor)
  else labelEditors.delete(obj)
  markDirty(obj)
}

export const isLabelInEditor = (obj: fabric.Object): boolean => labelEditors.has(obj)

// 文字が占める大きさ。文字が無ければ null
export const getLabelSize = (obj: fabric.Object): TextSize | null => {
  const textbox = labelEditors.get(obj) ?? (hasLabelText(obj) ? layoutLabel(obj) : null)
  return textbox && { width: textbox.width ?? 0, height: textbox.height ?? 0 }
}

// 文字を収めるのに必要な図形の高さ（拡大率を掛けた後の値）。roomy は余白を取ったとき、tight は詰めたとき
const getRequiredHeights = (
  obj: fabric.Object,
  textHeight = hasLabelText(obj) ? layoutLabel(obj).height : undefined
): { roomy: number; tight: number } => {
  if (textHeight === undefined) return { roomy: 0, tight: 0 }
  const { heightRatio, padding } = getLabelBox(obj)
  const heightWith = (space: number) => Math.ceil((textHeight + space * 2) / heightRatio)
  const tightPadding = isSticky(obj) ? padding : Math.min(TIGHT_PADDING, padding)
  return { roomy: heightWith(padding), tight: heightWith(tightPadding) }
}

// 手で決めた高さを控える。文字の余白より低くしたときは、詰めたまま保つ
export const keepHeight = (obj: fabric.Object, height: number): void => {
  const { isTight: _removed, ...data } = obj.data ?? {}
  const { roomy, tight } = getRequiredHeights(obj)
  const isTight = height < roomy && tight < roomy
  obj.data = isTight
    ? { ...data, isTight, minHeight: Math.max(height, tight) }
    : { ...data, minHeight: height }
}

// 文字がはみ出さないよう図形の高さを合わせる。上端は動かさず、手で決めた高さより小さくはしない
export const fitLabel = (obj: fabric.Object, textHeight?: number): boolean => {
  if (!obj.data || !canHaveLabel(obj) || isLinearObject(obj)) return false
  const current = (obj.height ?? 0) * Math.abs(obj.scaleY ?? 1)
  const minimum = obj.data.minHeight ?? current
  const { roomy, tight } = getRequiredHeights(obj, textHeight)
  const next = obj.data.isTight && tight <= minimum ? minimum : Math.max(minimum, roomy)
  if (Math.abs(next - current) < 0.5) return false
  // 広げる前の高さを控えておき、文字が減ったら戻せるようにする
  if (obj.data.minHeight === undefined) obj.data = { ...obj.data, minHeight: current }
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

export const removeLabel = (obj: fabric.Object): void => {
  const { label: _removed, ...data } = obj.data ?? {}
  obj.data = data
  markDirty(obj)
}
