import type { Layer, NodeType } from '@/types'
import { isPoint, isRecord } from './rawValue'
import type { SerializedObject } from './objectGraph'

const EMBEDDED_IMAGE = 'data:image/'
// 画像の内容・模様の画像。外部の URL だと、開くだけでその相手へ要求が出る
const IMAGE_KEYS = new Set(['src', 'source'])
const COLOR_KEYS = new Set([
  'fill',
  'stroke',
  'color',
  'backgroundColor',
  'textBackgroundColor',
  'baseFill',
  'baseStroke',
  'stickyColor',
  'textFill',
])
// 色としては使わない書き方。画面の背景に使ったとき、外部の画像を読みに行かせられる
const NOT_COLOR = /url\(|["'<\\]/i
export const isSafeColor = (value: string): boolean => !NOT_COLOR.test(value)
const NUMBER_KEYS = new Set([
  'left',
  'top',
  'width',
  'height',
  'scaleX',
  'scaleY',
  'skewX',
  'skewY',
  'angle',
  'opacity',
  'rx',
  'ry',
  'radius',
  'strokeWidth',
  'strokeDashOffset',
  'strokeMiterLimit',
  'fontSize',
  'lineHeight',
  'charSpacing',
])

const NODE_TYPES: Record<NodeType, true> = {
  RECTANGLE: true,
  ELLIPSE: true,
  LINE: true,
  TEXT: true,
  VECTOR: true,
  GROUP: true,
  FRAME: true,
  ARROW: true,
  STICKY: true,
  INSTANCE: true,
  POLYGON: true,
  SECTION: true,
}

export const isEmbeddedImage = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith(EMBEDDED_IMAGE)

// 計算できなかった値は、書き出したときに null になる
const isNumeric = (value: unknown): boolean =>
  value === null ||
  ((typeof value === 'number' || typeof value === 'string') && Number.isFinite(Number(value)))

const isSafeEntry = ([key, value]: [string, unknown], isInData: boolean): boolean => {
  // 当てたトークンの ID。色や大きさと同じ名前で入っている
  if (value === undefined || key === 'tokenRefs') return true
  if (IMAGE_KEYS.has(key) && !isRecord(value)) return isEmbeddedImage(value)
  // 線の形を、外部のファイルから読む指定
  if (key === 'sourcePath') return !value
  // グループの中身。文字だと、fabric がその名前のファイルを読みに行く
  if (key === 'objects' && !isInData && !Array.isArray(value)) return false
  if (COLOR_KEYS.has(key) && typeof value === 'string') return isSafeColor(value)
  if (NUMBER_KEYS.has(key) && !isInData && !isRecord(value)) return isNumeric(value)
  return isSafeValue(value, isInData || key === 'data')
}

// 切り抜き・画像の効果・文字を沿わせる線・部品の上書きなど、どこに書かれていても調べる。
// data はこのアプリの項目で、fabric の項目と名前が同じでも、数とは限らない
const isSafeValue = (value: unknown, isInData = false): boolean => {
  if (Array.isArray(value)) return value.every((item) => isSafeValue(item, isInData))
  return !isRecord(value) || Object.entries(value).every((entry) => isSafeEntry(entry, isInData))
}

// 形の合わない文字や線の道筋は、描く途中で例外になり、ボード全体の描画が止まる
const hasReadableData = ({ data, objects }: Record<string, unknown>): boolean => {
  const { label, elbow } = isRecord(data) ? data : {}
  if (label && !(isRecord(label) && isReadableLabel(label))) return false
  if (elbow && !(isRecord(elbow) && Array.isArray(elbow.points) && elbow.points.every(isPoint))) {
    return false
  }
  return !Array.isArray(objects) || objects.every((o) => isRecord(o) && hasReadableData(o))
}

const isReadableLabel = ({ text, fontSize, fill }: Record<string, unknown>): boolean =>
  typeof text === 'string' &&
  Number.isFinite(fontSize) &&
  (fill === undefined || fill === null || typeof fill === 'string')

// 貼り付けや JSON など、外から来た要素を開いてよいか
export const isSafeObject = (value: unknown): value is SerializedObject =>
  isRecord(value) && typeof value.type === 'string' && isSafeValue(value) && hasReadableData(value)

export const isLayer = (value: unknown): value is Layer =>
  isRecord(value) &&
  [value.id, value.name, value.objectId].every((v) => typeof v === 'string') &&
  typeof value.type === 'string' &&
  Object.prototype.hasOwnProperty.call(NODE_TYPES, value.type)
