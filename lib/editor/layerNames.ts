import type { fabric } from 'fabric'
import type { Layer, NodeType } from '@/types'
import { nodeTypeOf } from './nodeType'

const TYPE_NAMES: Record<NodeType, string> = {
  RECTANGLE: '四角',
  ELLIPSE: '丸',
  POLYGON: '図形',
  LINE: '線',
  ARROW: '矢印',
  TEXT: '文字',
  STICKY: '付箋',
  VECTOR: 'ペン',
  GROUP: 'グループ',
  FRAME: 'フォルダ',
  SECTION: 'フレーム',
  INSTANCE: '部品',
}
const SHAPE_NAMES: Record<string, string> = {
  diamond: 'ひし形',
  triangle: '三角',
  mosaic: 'モザイク',
}
const IMAGE_NAME = '画像'
const MAX_NAME_LENGTH = 24
// 旧バージョンが自動で付けていた名前（利用者が付けた名前と区別する）
const LEGACY_AUTO_NAME =
  /^(rectangle|circle|line|arrow|text|sticky|pencil|image|vector|長方形|円|三角形) \d+$/

export const typeNameOf = (obj: fabric.Object): string =>
  obj.type === 'image'
    ? IMAGE_NAME
    : (SHAPE_NAMES[obj.data?.type ?? ''] ?? TYPE_NAMES[nodeTypeOf(obj)])

export const getObjectText = (obj: fabric.Object): string =>
  obj.data?.label?.text || (obj as fabric.IText).text || ''

const headline = (text: string): string =>
  text
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
    ?.slice(0, MAX_NAME_LENGTH) ?? ''

// 「四角 3」のような、同じ種類の中で重ならない名前
export const nextTypeName = (base: string, layers: Layer[]): string => {
  const pattern = new RegExp(`^${base} (\\d+)$`)
  const used = layers.map((l) => Number(pattern.exec(l.name)?.[1] ?? 0))
  return `${base} ${Math.max(0, ...used) + 1}`
}

// 文字を持つ要素は書かれている内容を、それ以外は種類と連番を名前にする
export const autoLayerName = (obj: fabric.Object, layers: Layer[]): string =>
  headline(getObjectText(obj)) || nextTypeName(typeNameOf(obj), layers)

export const isAutoNamed = (layer: Layer): boolean =>
  layer.isAutoNamed ?? LEGACY_AUTO_NAME.test(layer.name)

// 書き換えた文字に合わせて、自動で付けた名前を付け直す
const refreshName = (obj: fabric.Object, layer: Layer, layers: Layer[]): Layer => {
  if (!isAutoNamed(layer)) return layer
  const text = headline(getObjectText(obj))
  const base = typeNameOf(obj)
  const isNumbered = layer.name.startsWith(`${base} `) || LEGACY_AUTO_NAME.test(layer.name)
  const name = text || (isNumbered ? layer.name : nextTypeName(base, layers))
  return name === layer.name ? layer : { ...layer, name, isAutoNamed: true }
}

// 要素の変更に合わせて、レイヤーの種類（一覧の絵）と、自動で付けた名前を付け直す。
// 矢じりを消して線にしたときのように、置いた後に種類が変わることがある。
// 変わらないときは同じ配列を返す
export const refreshLayer = (obj: fabric.Object, layers: Layer[]): Layer[] => {
  const layer = layers.find((l) => l.objectId === obj.data?.id)
  if (!layer) return layers
  const type = nodeTypeOf(obj)
  const named = refreshName(obj, layer, layers)
  const next = type === named.type ? named : { ...named, type }
  return next === layer ? layers : layers.map((l) => (l === layer ? next : l))
}
