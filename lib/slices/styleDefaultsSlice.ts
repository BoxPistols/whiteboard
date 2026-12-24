import type { StateCreator } from 'zustand'
import type { LineShape } from '../geometry/linear'
import { readJson, writeJson } from '../dom/safeStorage'
import { getBoardTone } from '../editor/boardTone'
import type { Theme } from '../editor/palette'
import type { CanvasStore } from '../store'

const STORAGE_KEY = 'twb-style-defaults'

// ボードの明るさに合わせて変える色。付箋の色は、どちらの明るさでも同じ
const TONED_KEYS = ['fill', 'stroke', 'textFill', 'lineStroke', 'penStroke'] as const
type TonedKey = (typeof TONED_KEYS)[number]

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
  lineShape?: LineShape
  // ペン
  penStroke?: string
  penWidth?: number
  // 文字
  fontSize?: number
  bold?: boolean
  // それぞれの色を選んだときの、ボードの明るさ
  tones?: Partial<Record<TonedKey, Theme>>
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
const LINE_SHAPES: LineShape[] = ['straight', 'elbow']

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
  if (LINE_SHAPES.some((shape) => shape === source.lineShape)) {
    result.lineShape = source.lineShape as LineShape
  }
  const tones = source.tones as Record<string, unknown> | null | undefined
  result.tones = Object.fromEntries(
    TONED_KEYS.flatMap((key) => {
      const tone = tones?.[key]
      return tone === 'light' || tone === 'dark' ? [[key, tone]] : []
    })
  )
  if (!isLegacy) return result
  const { fill: _fill, stroke: _stroke, strokeWidth: _width, ...rest } = result
  return rest
}

// 色を選んだときの明るさを添える。前の保存など、残っていないものは、いまの明るさで選んだものとする
const withTones = (defaults: Partial<StyleDefaults>, tone: Theme): StyleDefaults['tones'] =>
  Object.fromEntries(
    TONED_KEYS.filter((key) => defaults[key]).map((key) => [key, defaults.tones?.[key] ?? tone])
  )

export const createStyleDefaultsSlice: StateCreator<CanvasStore, [], [], StyleDefaultsSlice> = (
  set,
  get
) => ({
  styleDefaults: INITIAL,
  setStyleDefaults: (defaults) => {
    const { styleDefaults } = get()
    const tones = { ...styleDefaults.tones, ...withTones(defaults, getBoardTone(get())) }
    const merged = { ...styleDefaults, ...defaults, tones }
    writeJson(STORAGE_KEY, merged)
    set({ styleDefaults: merged })
  },
  loadSavedStyleDefaults: () => {
    const raw = readJson(STORAGE_KEY)
    if (!raw) return
    const saved = sanitize(raw)
    const { styleDefaults } = get()
    const tones = { ...styleDefaults.tones, ...withTones(saved, getBoardTone(get())) }
    set({ styleDefaults: { ...styleDefaults, ...saved, tones } })
  },
})
