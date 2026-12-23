// キャンバス編集まわりの i18n 対象文言
export const EDITOR_LABELS = {
  copySuffix: ' copy',
  group: 'Group',
  text: 'text',
  unlock: 'ロックを解除',
  stopAutoLayout: '自動で並べるのをやめる',
  boardMenu: 'ボードの操作',
} as const

export const PANEL_LABELS = {
  layers: 'レイヤー',
  assets: 'アセット',
  tokens: 'トークン',
  properties: 'プロパティ',
  selectHint: '要素を選択すると、ここで調整できます',
  layout: 'レイアウト',
  length: '長さ',
  width: '幅',
  height: '高さ',
  rotation: '回転',
  cornerRadius: '角丸',
  lockAspect: '縦横比を固定',
  unlockAspect: '縦横比の固定を解除',
  opacity: '不透明度',
  fill: '塗り',
  stroke: '線',
  strokeWidth: '線の太さ',
  text: '文字',
  fontSize: '文字サイズ',
  palette: 'パレット',
  groupColors: 'グループ内の色',
  close: '閉じる',
  notes: 'ページメモ',
} as const

export const FILE_LABELS = {
  menu: 'ファイル',
  exportJson: 'JSON で書き出す',
  exportSvg: 'SVG で書き出す',
  exportPng: 'PNG で書き出す',
  importJson: 'JSON を読み込む',
  importError: 'ファイルを読み込めませんでした。このツールで書き出した JSON か確認してください。',
  reset: 'すべてのページを消去',
  resetConfirm:
    'すべてのページの内容を消去しますか？この操作は取り消せません。（登録済みのコンポーネントとトークンは残ります）',
} as const

export const SCALE_LABEL = '拡大縮小'
export const SCALE_HINT = '拡大縮小 (K)：線幅・文字・矢じりも含めて比例で変形'
