import type { fabric } from 'fabric'
import type { ObjectProperties } from '../store'
import type { StyleDefaults } from '../slices/styleDefaultsSlice'
import { disconnect } from '../connectors/connectors'
import { getLinearEndpoints, isLinearObject, setLinearEndpoints } from '../geometry/linear'
import { resizeObjectTo } from '../geometry/resize'
import { isSticky, markDirty } from '../label/shapeLabel'
import { writeTextStyle, type TextStyle } from '../text/textStyle'
import { isTextObject } from '../text/textTypes'
import type { LineHeads } from '../canvasUtils'
import { dashFor } from './dash'
import { getDisplayPosition, isAspectLocked, kindOfObject } from './objectProps'
import { DEFAULT_STROKE_WIDTH, type Theme } from './palette'

export type PropertyKey = keyof ObjectProperties
export type PropertyValue = string | number | boolean

const TEXT_KEYS = new Set<PropertyKey>(['text', 'fontSize', 'textFill', 'textAlign', 'bold'])
const STYLE_KEYS = new Set<PropertyKey>([
  ...TEXT_KEYS,
  'fill',
  'stroke',
  'strokeWidth',
  'isDashed',
  'cornerRadius',
  'heads',
])

// 生の値で編集したら、そのプロパティのトークン参照は解除する（文字だけの要素の色は fill に持つ）
const dropTokenRef = (obj: fabric.Object, key: PropertyKey): void => {
  const ref = key === 'textFill' && isTextObject(obj) ? 'fill' : key
  const refs = obj.data?.tokenRefs as Record<string, string> | undefined
  if (!refs?.[ref]) return
  const { [ref]: _removed, ...rest } = refs
  obj.data = { ...obj.data, tokenRefs: rest }
}

const setColor = (obj: fabric.Object, key: 'fill' | 'stroke', color: string, theme: Theme) => {
  if (isTextObject(obj)) return
  if (isLinearObject(obj)) {
    // 矢印は軸と矢じりを同じ色に保つ
    obj.set({ fill: color, stroke: color })
    obj.data = { ...obj.data, baseFill: color, baseStroke: color, baseTheme: theme }
    return
  }
  obj.set({ [key]: color })
  if (key === 'stroke' && !obj.strokeWidth && color !== 'transparent') {
    // 太さが 0 のままだと、色を選んでも何も変わらないように見える
    obj.set({ strokeWidth: DEFAULT_STROKE_WIDTH })
  }
  // 付箋の色は、テーマを切り替えても変えない
  obj.data = isSticky(obj)
    ? { ...obj.data, ...(key === 'fill' && { stickyColor: color }) }
    : { ...obj.data, [key === 'fill' ? 'baseFill' : 'baseStroke']: color, baseTheme: theme }
}

const setStrokeWidth = (obj: fabric.Object, strokeWidth: number): void => {
  if (isTextObject(obj) || isSticky(obj) || obj.type === 'image') return
  obj.set({ strokeWidth, ...(obj.data?.isDashed && { strokeDashArray: dashFor(strokeWidth) }) })
}

const setDashed = (obj: fabric.Object, isDashed: boolean): void => {
  if (isTextObject(obj) || isSticky(obj) || obj.type === 'image') return
  obj.set({ strokeDashArray: isDashed ? dashFor(obj.strokeWidth ?? 0) : undefined })
  obj.data = { ...obj.data, isDashed }
}

const setHeads = (obj: fabric.Object, heads: LineHeads): void => {
  if (obj.data?.type !== 'arrow') return
  obj.data = { ...obj.data, heads }
  setLinearEndpoints(obj, ...getLinearEndpoints(obj))
}

// 線を動かしたり傾けたりしたら、つながりを外す（外さないと、すぐ元の位置に引き直される）
const DETACHING_KEYS = new Set<PropertyKey>(['left', 'top', 'width', 'angle'])

// 要素1つの値を変える。見た目に関する値は、グループなら中の要素すべてに適用する
export const applyProperty = (
  obj: fabric.Object,
  key: PropertyKey,
  value: PropertyValue,
  theme: Theme
): void => {
  if (obj.type === 'group' && STYLE_KEYS.has(key)) {
    // インスタンスの見た目は、部品の側か上書きで変える
    if (obj.data?.type === 'instance') return
    ;(obj as fabric.Group).getObjects().forEach((o) => applyProperty(o, key, value, theme))
    obj.dirty = true
    return
  }
  dropTokenRef(obj, key)
  if (DETACHING_KEYS.has(key)) disconnect(obj)
  if (TEXT_KEYS.has(key)) writeTextStyle(obj, { [key]: value } as TextStyle, theme)
  else if (key === 'fill' || key === 'stroke') setColor(obj, key, value as string, theme)
  else if (key === 'strokeWidth') setStrokeWidth(obj, value as number)
  else if (key === 'isDashed') setDashed(obj, value as boolean)
  else if (key === 'heads') setHeads(obj, value as LineHeads)
  else if (key === 'cornerRadius') {
    if (obj.type === 'rect') (obj as fabric.Rect).set({ rx: Number(value), ry: Number(value) })
  } else if (key === 'width' || key === 'height') {
    // 拡大率ではなく形状を更新し、線幅・文字・矢じりを変形させない
    resizeObjectTo(obj, { [key]: value as number }, isAspectLocked(obj))
  } else if (key === 'angle') obj.rotate(value as number)
  else if (key === 'opacity') obj.set({ opacity: value as number })
  else if (key === 'left' || key === 'top') {
    obj.set(key, (obj[key] ?? 0) + (value as number) - getDisplayPosition(obj)[key])
  }
  obj.setCoords()
  markDirty(obj)
}

// 変えた値のうち、次に描く要素へ引き継ぐもの
export const styleToRemember = (
  obj: fabric.Object,
  key: PropertyKey,
  value: PropertyValue
): Partial<StyleDefaults> => {
  const kind = kindOfObject(obj)
  const color = typeof value === 'string' ? value : ''
  const size = typeof value === 'number' ? value : undefined
  if (kind === 'sticky') return key === 'fill' ? { stickyColor: color } : {}
  if (kind === 'text') {
    if (key === 'textFill') return { textFill: color }
    return key === 'fontSize' ? { fontSize: size } : {}
  }
  if (kind === 'linear') {
    if (key === 'stroke' || key === 'fill') return { lineStroke: color }
    return key === 'strokeWidth' ? { lineWidth: size } : {}
  }
  if (kind === 'pen') {
    if (key === 'stroke') return { penStroke: color }
    return key === 'strokeWidth' ? { penWidth: size } : {}
  }
  if (kind !== 'shape') return {}
  if (key === 'fill') return { fill: color }
  // 線の色を選んだときに太さが付くことがあるため、実際の太さも引き継ぐ
  if (key === 'stroke') return { stroke: color, strokeWidth: obj.strokeWidth ?? 0 }
  return key === 'strokeWidth' ? { strokeWidth: size } : {}
}
