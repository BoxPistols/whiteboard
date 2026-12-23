import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../store'

const STORAGE_KEY = 'twb-style-defaults'

// 新規オブジェクト作成時に引き継ぐスタイル既定値。
// 種類ごとに分けて覚える（付箋の色を変えたあとに描いた図形まで、同じ色にならないように）。
// 色の空文字は「まだ選んでいない」で、テーマに合わせた初期色を使う
export interface StyleDefaults {
  fill: string
  stroke: string
  strokeWidth: number
  textFill: string
  // 付箋の背景色（前回選択したカラーを引き継ぐ）
  stickyColor: string
  // 線・矢印
  lineStroke?: string
  lineWidth?: number
  // ペン
  penStroke?: string
  penWidth?: number
  // 文字
  fontSize?: number
  bold?: boolean
}

// スタイル既定値のスライス。store.ts(モノリス)からの段階的分割。
export interface StyleDefaultsSlice {
  styleDefaults: StyleDefaults
  setStyleDefaults: (defaults: Partial<StyleDefaults>) => void
  loadSavedStyleDefaults: () => void
}

const INITIAL: StyleDefaults = {
  fill: '',
  stroke: '',
  strokeWidth: 2,
  textFill: '',
  stickyColor: '#FEF3B5',
}
// 旧バージョンの初期値。利用者が選んだ色ではないので、引き継がない
const LEGACY_INITIAL = { fill: 'rgba(107, 114, 128, 0.5)', stroke: '#6B7280', strokeWidth: 0 }

const STRING_KEYS = [
  'fill',
  'stroke',
  'textFill',
  'stickyColor',
  'lineStroke',
  'penStroke',
] as const
const NUMBER_KEYS = ['strokeWidth', 'lineWidth', 'penWidth', 'fontSize'] as const
const BOOLEAN_KEYS = ['bold'] as const

// 汚染された localStorage を弾くため、各フィールドを明示的に型検証する
const sanitize = (raw: unknown): Partial<StyleDefaults> => {
  if (!raw || typeof raw !== 'object') return {}
  const source = raw as Record<string, unknown>
  const isLegacy =
    source.fill === LEGACY_INITIAL.fill &&
    source.stroke === LEGACY_INITIAL.stroke &&
    source.strokeWidth === LEGACY_INITIAL.strokeWidth
  const result: Partial<StyleDefaults> = {}
  STRING_KEYS.forEach((key) => {
    const value = source[key]
    if (typeof value === 'string') result[key] = value
  })
  NUMBER_KEYS.forEach((key) => {
    const value = source[key]
    if (typeof value === 'number' && Number.isFinite(value)) result[key] = value
  })
  BOOLEAN_KEYS.forEach((key) => {
    const value = source[key]
    if (typeof value === 'boolean') result[key] = value
  })
  if (!isLegacy) return result
  const { fill: _fill, stroke: _stroke, strokeWidth: _width, ...rest } = result
  return rest
}

export const createStyleDefaultsSlice: StateCreator<CanvasStore, [], [], StyleDefaultsSlice> = (
  set,
  get
) => ({
  styleDefaults: INITIAL,
  setStyleDefaults: (defaults) => {
    const merged = { ...get().styleDefaults, ...defaults }
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
      } catch (e) {
        console.error('Failed to save style defaults:', e)
      }
    }
    set({ styleDefaults: merged })
  },
  loadSavedStyleDefaults: () => {
    if (typeof window === 'undefined') return
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (!saved) return
      set({ styleDefaults: { ...get().styleDefaults, ...sanitize(JSON.parse(saved)) } })
    } catch (e) {
      console.error('Failed to load style defaults:', e)
    }
  },
})
