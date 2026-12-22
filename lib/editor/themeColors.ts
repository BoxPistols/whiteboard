import type { fabric } from 'fabric'
import { convertColorForTheme } from '../colorUtils'

type Theme = 'light' | 'dark'
type ColorKey = 'fill' | 'stroke'

const TEXT_TYPES = new Set(['i-text', 'text', 'textbox'])
const BASE_KEYS = { fill: 'baseFill', stroke: 'baseStroke' } as const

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
    if (!base || TEXT_TYPES.has(obj.type ?? '')) return
    if (current === convertColorForTheme(base, other)) obj.set(key, base)
    return
  }
  // グループ経由で塗り替えた子は base が古いことがあるため、上書きしない
  if (obj.group && base && current !== base) return
  obj.set(key, convertColorForTheme(base || current, theme))
}

const applyThemeToObject = (obj: fabric.Object, theme: Theme): void => {
  applyColor(obj, 'fill', theme)
  applyColor(obj, 'stroke', theme)
  if (obj.type === 'group') {
    ;(obj as fabric.Group).getObjects().forEach((child) => applyThemeToObject(child, theme))
  }
  obj.dirty = true
}

// 作成時のテーマと現在のテーマが違う要素の色を、グループやインスタンスの中身まで含めて合わせる
export const applyThemeColors = (canvas: fabric.Canvas, theme: Theme): void => {
  canvas.getObjects().forEach((obj) => applyThemeToObject(obj, theme))
}
