import type { fabric } from 'fabric'
import { convertColorForTheme } from '../colorUtils'
import { isTextObject } from '../text/textTypes'
import { FRAME_COLOR_PAIRS, SHAPE_COLOR_PAIRS, type Theme } from './palette'

type ColorKey = 'fill' | 'stroke'

const BASE_KEYS = { fill: 'baseFill', stroke: 'baseStroke' } as const

// 初期色は、テーマごとに決めた対の色へ置き換える（明暗の計算では、濁ったり背景に埋もれたりするため）
const convert = (obj: fabric.Object, color: string, theme: Theme): string => {
  const isFrame = obj.data?.type === 'frame' || !!obj.data?.frame
  const pairs = isFrame ? FRAME_COLOR_PAIRS : SHAPE_COLOR_PAIRS
  const key = color.toUpperCase()
  const pair = pairs.find((p) => p.light === key || p.dark === key)
  return pair ? pair[theme] : convertColorForTheme(color, theme)
}

const applyColor = (obj: fabric.Object, key: ColorKey, theme: Theme): void => {
  const { data } = obj
  const current = obj[key]
  // トークン参照を持つ色は、トークン側のモード値で決まるため変換しない
  if (!data?.baseTheme || data.tokenRefs?.[key]) return
  if (typeof current !== 'string' || !current || current === 'transparent') return
  const base = data[BASE_KEYS[key]]
  if (data.baseTheme === theme) {
    // 変換後の色のままなら、作成時の色へ戻す。文字色は背景に応じた自動反転に任せる
    const other = theme === 'dark' ? 'light' : 'dark'
    if (!base || isTextObject(obj)) return
    if (current === convert(obj, base, other)) obj.set(key, base)
    return
  }
  // グループ経由で塗り替えた子は base が古いことがあるため、上書きしない
  if (obj.group && base && current !== base) return
  obj.set(key, convert(obj, base || current, theme))
}

// 図形の中の文字の色。自動で決めた色は図形の塗りに追従するため、選んだ色だけを変換する
const applyLabelColor = (obj: fabric.Object, theme: Theme): void => {
  const label = obj.data?.label
  if (!label?.fill || !label.baseTheme || obj.data?.tokenRefs?.textFill) return
  const base = label.baseFill ?? label.fill
  const fill = label.baseTheme === theme ? base : convertColorForTheme(base, theme)
  if (fill !== label.fill) obj.data = { ...obj.data, label: { ...label, fill } }
}

const applyThemeToObject = (obj: fabric.Object, theme: Theme): void => {
  applyColor(obj, 'fill', theme)
  applyColor(obj, 'stroke', theme)
  applyLabelColor(obj, theme)
  if (obj.type === 'group') {
    ;(obj as fabric.Group).getObjects().forEach((child) => applyThemeToObject(child, theme))
  }
  obj.dirty = true
}

// 作成時のテーマと現在のテーマが違う要素の色を、グループやインスタンスの中身まで含めて合わせる
export const applyThemeColors = (canvas: fabric.Canvas, theme: Theme): void => {
  canvas.getObjects().forEach((obj) => applyThemeToObject(obj, theme))
}
