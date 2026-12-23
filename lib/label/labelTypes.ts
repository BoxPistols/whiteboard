export type LabelAlign = 'left' | 'center' | 'right'

// 図形・付箋の中や、線の上に書く文字。その要素が持つため、移動・回転・複製しても離れない
export interface ShapeLabel {
  text: string
  fontSize: number
  align: LabelAlign
  // 未指定なら、図形の塗りに応じて読みやすい色（白か黒）を自動で選ぶ
  fill?: string
  // テーマ切替時に色を変換するための元の色
  baseFill?: string
  baseTheme?: 'light' | 'dark'
  bold?: boolean
  // 上揃え（付箋）。未指定は上下中央
  isTop?: boolean
  // 背景と本文が別要素だった頃の、本文側のID。古い上書き設定を引き継ぐために残す
  legacyNodeId?: string
}
