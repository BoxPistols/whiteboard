import type { TokensData, TokenType } from './tokenTypes'

// 永続化キー（ボード全体。trivial サイズなので localStorage で十分）
export const TOKENS_STORAGE_KEY = 'twb-tokens'

// スキーマバージョン
export const TOKENS_DATA_VERSION = 1 as const

// 既定モード（テーマ light/dark に対応）
export const MODE_LIGHT = 'light'
export const MODE_DARK = 'dark'

// 既定コレクション ID
export const DEFAULT_COLLECTION_ID = 'default'

// トークンが取りうるプロパティ（オブジェクト側の参照キー）
export const BINDABLE_PROPS = [
  'fill',
  'stroke',
  'textFill',
  'strokeWidth',
  'fontSize',
  'cornerRadius',
] as const
export type BindableProp = (typeof BINDABLE_PROPS)[number]

// プロパティ別に許可するトークン型（色は color、大きさは dimension/number）
export const PROP_ALLOWED_TYPES: Record<BindableProp, TokenType[]> = {
  fill: ['color'],
  stroke: ['color'],
  textFill: ['color'],
  strokeWidth: ['dimension', 'number'],
  fontSize: ['dimension', 'number'],
  cornerRadius: ['dimension', 'number'],
}

// i18n 対象ラベル（ハードコード禁止のため定数化）
export const TOKEN_TYPE_LABELS: Record<TokenType, string> = {
  color: 'カラー',
  dimension: 'サイズ',
  number: '数値',
}

export const TOKEN_LABELS = {
  panelTitle: 'デザイントークン',
  collections: 'コレクション',
  modes: 'モード',
  tokens: 'トークン',
  addCollection: 'コレクション追加',
  addMode: 'モード追加',
  addToken: 'トークン追加',
  rename: '名前変更',
  remove: '削除',
  close: '閉じる',
  name: '名前',
  type: '種別',
  value: '値',
  bindToToken: 'トークン参照にする',
  unbind: '参照を解除',
  missingToken: '参照先のトークンが見つかりません',
  exportDTCG: 'DTCG エクスポート',
  importDTCG: 'DTCG インポート',
  newCollectionName: '新しいコレクション',
  newModeName: '新しいモード',
  newTokenName: 'new-token',
  saveCurrent: '現在の値をトークンに登録',
  addStarter: '基本セットを追加',
  empty: '色・角丸・線幅・文字サイズに名前を付けて、ボード全体で使い回せます。',
  applyHint: '要素を選ぶと、クリックで適用できます',
  manage: '一覧を編集',
  colors: '色',
  sizes: 'サイズ',
  applyTo: '適用先',
  editValue: 'の値を変更',
} as const

export const BINDABLE_PROP_LABELS: Record<BindableProp, string> = {
  fill: '塗り',
  stroke: '線',
  textFill: '文字色',
  strokeWidth: '線幅',
  fontSize: '文字サイズ',
  cornerRadius: '角丸',
}

// 名前の先頭で用途を表す（例: radius/md → 角丸）。一致すれば適用先を自動で決められる
export const TOKEN_NAME_PREFIX: Record<BindableProp, string> = {
  fill: 'color',
  stroke: 'color',
  textFill: 'color',
  strokeWidth: 'border',
  fontSize: 'font',
  cornerRadius: 'radius',
}

type StarterToken = { name: string; type: TokenType; light: string | number; dark?: string }

// すぐ使い始めるための最小セット
export const STARTER_TOKENS: StarterToken[] = [
  { name: 'color/primary', type: 'color', light: '#2563eb', dark: '#60a5fa' },
  { name: 'color/surface', type: 'color', light: '#f3f4f6', dark: '#1f2937' },
  { name: 'color/border', type: 'color', light: '#9ca3af', dark: '#6b7280' },
  { name: 'color/text', type: 'color', light: '#111827', dark: '#f9fafb' },
  { name: 'color/success', type: 'color', light: '#15803d', dark: '#4ade80' },
  { name: 'color/warning', type: 'color', light: '#b45309', dark: '#fbbf24' },
  { name: 'color/danger', type: 'color', light: '#b91c1c', dark: '#f87171' },
  { name: 'radius/sm', type: 'dimension', light: 4 },
  { name: 'radius/md', type: 'dimension', light: 8 },
  { name: 'radius/lg', type: 'dimension', light: 16 },
  { name: 'border/thin', type: 'dimension', light: 1 },
  { name: 'border/regular', type: 'dimension', light: 2 },
  { name: 'border/bold', type: 'dimension', light: 4 },
  { name: 'font/body', type: 'dimension', light: 16 },
  { name: 'font/title', type: 'dimension', light: 24 },
  { name: 'font/heading', type: 'dimension', light: 40 },
]

// 既定の各型のデフォルト値（新規トークン作成時の初期値）
export const TOKEN_TYPE_DEFAULT_VALUE: Record<TokenType, string | number> = {
  color: '#6B7280',
  dimension: 0,
  number: 0,
}

// 空の初期データ（既定コレクション + light/dark モード、トークンは空）
export const createEmptyTokensData = (): TokensData => ({
  version: TOKENS_DATA_VERSION,
  modes: [
    { id: MODE_LIGHT, name: 'Light' },
    { id: MODE_DARK, name: 'Dark' },
  ],
  collections: [{ id: DEFAULT_COLLECTION_ID, name: 'Default', modeIds: [MODE_LIGHT, MODE_DARK] }],
  tokens: [],
})
