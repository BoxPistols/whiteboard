import { DEFAULT_FONT_SIZE, DEFAULT_STROKE_WIDTH, SHAPE_RADIUS } from '../editor/palette'
import type { ModeId, TokensData, TokenType, TokenValue } from './tokenTypes'

// 永続化キー（ボード全体。trivial サイズなので localStorage で十分）
export const TOKENS_STORAGE_KEY = 'twb-tokens'

// スキーマバージョン
export const TOKENS_DATA_VERSION = 1 as const

// 既定モード（テーマ light/dark に対応）
export const MODE_LIGHT = 'light'
export const MODE_DARK = 'dark'

// 既定コレクション
export const DEFAULT_COLLECTION_ID = 'default'
export const DEFAULT_COLLECTION_NAME = 'Default'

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

// 種類の名前
export const TOKEN_TYPE_LABELS: Record<TokenType, string> = {
  color: '色',
  dimension: '大きさ',
  number: '数値',
}

export const TOKEN_LABELS = {
  panelTitle: 'デザイントークン',
  // パネル
  empty: '色や大きさに名前を付け、使っている所をまとめて変える',
  addStarter: '基本セットを追加',
  manage: '一覧を編集',
  // 案内。折り返すと行の位置がずれるため、いちばん狭いパネルでも1行に収まる長さにする
  selectHint: '要素を選ぶと使えます',
  applyHint: '押すと要素に使えます',
  releaseHint: 'もう一度押すと外れます',
  cannotApply: 'この要素には使えません',
  applyTo: '当てる先',
  others: 'その他',
  createFromSelection: 'いまの値から作る',
  editSuffix: 'を編集',
  // 右のパネルで、値の横に出すボタン
  bindToToken: 'トークンを使う',
  unbind: 'トークンを外す',
  missingToken: '削除したトークンを使っています',
  saveCurrent: 'いまの値からトークンを作る',
  // 編集
  name: '名前',
  type: '種類',
  value: '値',
  transparent: '透明',
  remove: '削除',
  removeSuffix: 'を削除',
  addToken: 'トークンを追加',
  newTokenName: '名前なし',
  addCollection: '分類を追加',
  collectionName: '分類の名前',
  defaultCollection: '基本',
  newCollectionName: '新しい分類',
  removeCollectionConfirm: 'と、中のトークンをすべて削除しますか？',
  removeModeConfirm: 'の値をすべて削除しますか？',
  // ファイル
  importDTCG: 'ファイルから読み込む',
  exportDTCG: 'ファイルに書き出す',
  fileFormat: 'DTCG 形式の JSON',
  chooseMode: 'どちらの値として読み込みますか',
  bothModes: '両方',
  cancelImport: 'やめる',
  importError: '読み込めるトークンがありません。DTCG 形式の JSON を選んでください。',
} as const

// 読み込んだ後に出す文。省いたものがあれば、その数も伝える
export const describeImport = (imported: number, skipped: number): string =>
  `${imported}個を読み込みました${skipped > 0 ? `。${skipped}個は使えない値のため省きました` : ''}`

// 明暗のどちらの値か書かれていないファイルが、いまある値を変えるときの問いかけ
export const describeUnclearMode = (changed: number): string =>
  `いまある${changed}個の値が変わります。${TOKEN_LABELS.chooseMode}`

// 画面の明暗に対応するモードは、保存している名前に関わらず日本語で出す
export const MODE_LABELS: Partial<Record<ModeId, string>> = {
  [MODE_LIGHT]: 'ライト',
  [MODE_DARK]: 'ダーク',
}

export const BINDABLE_PROP_LABELS: Record<BindableProp, string> = {
  fill: '塗り',
  stroke: '線',
  textFill: '文字の色',
  strokeWidth: '線の太さ',
  fontSize: '文字の大きさ',
  cornerRadius: '角丸',
}

// トークンの用途。名前の先頭で表す（例: radius/md → 角丸）
export type TokenUsage = 'color' | 'radius' | 'border' | 'font'

export interface TokenUsageSpec {
  id: TokenUsage
  label: string
  type: TokenType
  // 当てられる項目。色だけは、どこに当てるかを選ぶ
  props: readonly BindableProp[]
  // 要素の値を使わずに作るときの、はじめの値
  initialValue: TokenValue
  // 大きさの範囲。右のパネルの入力欄と同じにする
  min?: number
  max?: number
}

// 用途ごとの区画。一覧ではこの順に並べる
export const TOKEN_USAGES: readonly TokenUsageSpec[] = [
  {
    id: 'color',
    label: '色',
    type: 'color',
    props: ['fill', 'stroke', 'textFill'],
    initialValue: '#6B7280',
  },
  {
    id: 'radius',
    label: BINDABLE_PROP_LABELS.cornerRadius,
    type: 'dimension',
    props: ['cornerRadius'],
    initialValue: SHAPE_RADIUS,
    min: 0,
    max: 9999,
  },
  {
    id: 'border',
    label: BINDABLE_PROP_LABELS.strokeWidth,
    type: 'dimension',
    props: ['strokeWidth'],
    initialValue: DEFAULT_STROKE_WIDTH,
    min: 0,
    max: 100,
  },
  {
    id: 'font',
    label: BINDABLE_PROP_LABELS.fontSize,
    type: 'dimension',
    props: ['fontSize'],
    initialValue: DEFAULT_FONT_SIZE,
    // 0 にすると、文字が見えなくなる
    min: 1,
    max: 400,
  },
]

// 用途の決まっていない大きさのトークンを、当てられる項目
export const SIZE_PROPS: readonly BindableProp[] = ['cornerRadius', 'strokeWidth', 'fontSize']

interface StarterToken {
  name: string
  // 何に使うものか。名前は、ほかのデザインツールと受け渡しやすい英語のままにして、一覧で添える
  label: string
  type: TokenType
  light: string | number
  dark?: string
}

// すぐ使い始めるための最小セット
export const STARTER_TOKENS: StarterToken[] = [
  { name: 'color/primary', label: 'おもな色', type: 'color', light: '#2563eb', dark: '#60a5fa' },
  { name: 'color/surface', label: '面', type: 'color', light: '#f3f4f6', dark: '#1f2937' },
  { name: 'color/border', label: '枠線', type: 'color', light: '#9ca3af', dark: '#6b7280' },
  { name: 'color/text', label: '文字', type: 'color', light: '#111827', dark: '#f9fafb' },
  { name: 'color/success', label: '成功', type: 'color', light: '#15803d', dark: '#4ade80' },
  { name: 'color/warning', label: '注意', type: 'color', light: '#b45309', dark: '#fbbf24' },
  { name: 'color/danger', label: '危険', type: 'color', light: '#b91c1c', dark: '#f87171' },
  { name: 'radius/sm', label: '小さめ', type: 'dimension', light: 4 },
  { name: 'radius/md', label: 'ふつう', type: 'dimension', light: 8 },
  { name: 'radius/lg', label: '大きめ', type: 'dimension', light: 16 },
  { name: 'border/thin', label: '細い', type: 'dimension', light: 1 },
  { name: 'border/regular', label: 'ふつう', type: 'dimension', light: 2 },
  { name: 'border/bold', label: '太い', type: 'dimension', light: 4 },
  { name: 'font/body', label: '本文', type: 'dimension', light: 16 },
  { name: 'font/title', label: '小見出し', type: 'dimension', light: 24 },
  { name: 'font/heading', label: '見出し', type: 'dimension', light: 40 },
]

const STARTER_LABELS = new Map(STARTER_TOKENS.map(({ name, label }) => [name, label]))

// 基本セットのトークンが、何に使うものか
export const describeToken = (name: string): string | undefined => STARTER_LABELS.get(name)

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
  collections: [
    {
      id: DEFAULT_COLLECTION_ID,
      name: DEFAULT_COLLECTION_NAME,
      modeIds: [MODE_LIGHT, MODE_DARK],
    },
  ],
  tokens: [],
})
