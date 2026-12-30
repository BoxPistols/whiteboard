import type { fabric } from 'fabric'
import type { ObjectProperties } from '../store'
import { recordInstanceResize } from '../components/instanceChanges'
import type { StyleDefaults } from '../slices/styleDefaultsSlice'
import { disconnect } from '../connectors/connectors'
import { getOtherBoxes } from '../connectors/elbowConnector'
import {
  getLinearEndpoints,
  getLinearPoints,
  isLinearObject,
  setLinearPoints,
  setLineShape,
  type LineShape,
} from '../geometry/linear'
import {
  captureGeometry,
  refitGroupInPlace,
  resizeObjectTo,
  setStrokeWidth,
} from '../geometry/resize'
import { isSticky, markDirty } from '../label/shapeLabel'
import { setInstanceBold } from '../text/bold'
import { writeTextStyle, type TextStyle } from '../text/textStyle'
import { dropTokenRefs } from '../tokens/refKeys'
import { releaseScaledRefs } from '../tokens/releaseScaledRefs'
import type { LineHeads } from '../canvasUtils'
import { dashFor } from './dash'
import { rememberChosen } from './chosenColor'
import {
  getDisplayPosition,
  holdsProperty,
  isAspectLocked,
  kindOfObject,
  readObjectProps,
} from './objectProps'
import { DEFAULT_STROKE_WIDTH, type Theme } from './palette'

export type PropertyKey = keyof ObjectProperties
export type PropertyValue = string | number | boolean
// 要素ごとの、いまの値から次の値を決める関数。値がそろっていない要素を、それぞれの値のまま増減させる
export type PropertyChange = PropertyValue | ((current: PropertyValue) => PropertyValue)

const TEXT_KEYS = new Set<PropertyKey>(['text', 'fontSize', 'textFill', 'textAlign', 'bold'])
const STYLE_KEYS = new Set<PropertyKey>([
  ...TEXT_KEYS,
  'fill',
  'stroke',
  'strokeWidth',
  'isDashed',
  'cornerRadius',
  'mosaicSize',
  'heads',
  'lineShape',
])

const setColor = (obj: fabric.Object, key: 'fill' | 'stroke', color: string, theme: Theme) => {
  if (isLinearObject(obj)) {
    // 矢印は軸と矢じりを同じ色に保つ
    obj.set({ fill: color, stroke: color })
    rememberChosen(obj, 'stroke', color, theme)
    return
  }
  obj.set({ [key]: color })
  if (key === 'stroke' && !obj.strokeWidth && color !== 'transparent') {
    // 太さが 0 のままだと、色を選んでも何も変わらないように見える
    setStrokeWidth(obj, DEFAULT_STROKE_WIDTH)
  }
  // 付箋の色は、テーマを切り替えても変えない
  if (isSticky(obj)) obj.data = { ...obj.data, stickyColor: color }
  else rememberChosen(obj, key, color, theme)
}

const setDashed = (obj: fabric.Object, isDashed: boolean): void => {
  obj.set({ strokeDashArray: isDashed ? dashFor(obj.strokeWidth ?? 0) : undefined })
  obj.data = { ...obj.data, isDashed }
}

const setHeads = (obj: fabric.Object, heads: LineHeads): void => {
  if (obj.data?.type !== 'arrow') return
  obj.data = { ...obj.data, heads }
  setLinearPoints(obj, getLinearPoints(obj))
}

const setShape = (obj: fabric.Object, shape: LineShape): void =>
  setLineShape(obj, shape, getOtherBoxes(obj, ...getLinearEndpoints(obj)))

// 幅か高さを変える。つまみを引いたときと同じく、線の太さや文字は変えない。
// 「線や文字も一緒に拡大縮小」のときは、それらも含めて全体を比例で変える
const setSize = (
  obj: fabric.Object,
  key: 'width' | 'height',
  value: number,
  isScale: boolean
): void => {
  const before = captureGeometry(obj)
  const isLocked = isAspectLocked(obj)
  const mode = isScale ? 'scale' : 'resize'
  const factor = resizeObjectTo(obj, { [key]: value }, isLocked, mode)
  recordInstanceResize(obj, isScale ? factor : undefined, isLocked ? undefined : [key])
  releaseScaledRefs(before)
}

// 線を動かしたり傾けたりしたら、つながりを外す（外さないと、すぐ元の位置に引き直される）
const DETACHING_KEYS = new Set<PropertyKey>(['left', 'top', 'width', 'angle'])

const isPropertyValue = (value: unknown): value is PropertyValue =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'

// 透明の塗りの透け具合を変えたときなど、値が変わらない要素には触らないよう、undefined を返す
const nextValue = (
  obj: fabric.Object,
  key: PropertyKey,
  change: (current: PropertyValue) => PropertyValue
): PropertyValue | undefined => {
  const current = readObjectProps(obj)[key]
  if (!isPropertyValue(current)) return undefined
  const next = change(current)
  return next === current ? undefined : next
}

// 要素1つの値を変える。見た目に関する値は、グループなら中の要素のうち、その項目を持つものすべてに適用する。
// theme は、いまのボードの明るさ
export const applyProperty = (
  obj: fabric.Object,
  key: PropertyKey,
  change: PropertyChange,
  theme: Theme,
  { isScale = false }: { isScale?: boolean } = {}
): void => {
  if (obj.type === 'group' && STYLE_KEYS.has(key)) {
    // インスタンスの見た目は、部品の側か上書きで変える
    if (obj.data?.type === 'instance') {
      if (key === 'bold') setInstanceBold(obj, change === true)
      return
    }
    ;(obj as fabric.Group).getObjects().forEach((o) => applyProperty(o, key, change, theme))
    // 線の太さや文字の大きさで、中の要素の大きさが変わることがある
    refitGroupInPlace(obj)
    return
  }
  if (!holdsProperty(obj, key)) return
  const value = typeof change === 'function' ? nextValue(obj, key, change) : change
  if (value === undefined) return
  dropTokenRefs(obj, key)
  if (DETACHING_KEYS.has(key)) disconnect(obj)
  if (TEXT_KEYS.has(key)) writeTextStyle(obj, { [key]: value } as TextStyle, theme)
  else if (key === 'fill' || key === 'stroke') setColor(obj, key, value as string, theme)
  else if (key === 'strokeWidth') setStrokeWidth(obj, value as number)
  else if (key === 'isDashed') setDashed(obj, value as boolean)
  else if (key === 'heads') setHeads(obj, value as LineHeads)
  else if (key === 'lineShape') setShape(obj, value as LineShape)
  else if (key === 'mosaicSize') obj.data = { ...obj.data, mosaicSize: Number(value) }
  else if (key === 'cornerRadius') {
    ;(obj as fabric.Rect).set({ rx: Number(value), ry: Number(value) })
  } else if (key === 'width' || key === 'height') setSize(obj, key, value as number, isScale)
  else if (key === 'angle') obj.rotate(value as number)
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
  if (!holdsProperty(obj, key)) return {}
  const kind = kindOfObject(obj)
  const color = typeof value === 'string' ? value : ''
  const size = typeof value === 'number' ? value : undefined
  if (kind === 'sticky') return key === 'fill' ? { stickyColor: color } : {}
  if (kind === 'text') {
    if (key === 'textFill') return { textFill: color }
    if (key === 'bold') return { bold: value === true }
    return key === 'fontSize' ? { fontSize: size } : {}
  }
  if (kind === 'linear') {
    if (key === 'stroke') return { lineStroke: color }
    if (key === 'lineShape') return { lineShape: value as LineShape }
    return key === 'strokeWidth' ? { lineWidth: size } : {}
  }
  if (kind === 'pen') {
    if (key === 'stroke') return { penStroke: color }
    return key === 'strokeWidth' ? { penWidth: size } : {}
  }
  if (kind !== 'shape') return {}
  if (key === 'fill') return { fill: color }
  // 線の色を選んだときに太さが付くことや、図形に入りきらない太さが減ることがあるため、
  // 実際の太さを引き継ぐ
  const { strokeWidth = 0 } = obj
  if (key === 'stroke') return { stroke: color, strokeWidth }
  return key === 'strokeWidth' ? { strokeWidth } : {}
}
