import type { SerializedObject } from '../editor/objectGraph'
import type { Theme } from '../editor/palette'
import type { FrameLayout } from '../frames/frameTypes'

// インスタンスごとの上書き。要素の nodeId をキーに持つ
export interface NodeOverride {
  text?: string
  bold?: boolean
  // 塗り。文字だけの要素では、文字の色
  fill?: string
  stroke?: string
  // 図形の中や線の上の文字の色
  textFill?: string
  // それぞれの色を選んだときの、ボードの明るさ。残っていない古い上書きは、明暗で変えない
  fillTone?: Theme
  strokeTone?: Theme
  textFillTone?: Theme
}
// 上書きできる色
export type OverrideColorKey = 'fill' | 'stroke' | 'textFill'
export type InstanceOverrides = Record<string, NodeOverride>

// 置いた先で決めた大きさ。変えた向きだけを持ち、ほかの向きは元の部品に合わせて変わる
export interface InstanceSize {
  width?: number
  height?: number
}

// 部品の中では、フレームを「フレームだった図形」として持つ（置いた部品の中でまで、フレームとして働かないように）。
// 並べ直すときと、編集や切り離しでボードのフレームに戻すときに使う
export interface FrameRole {
  layout?: FrameLayout
  // 中に入っている要素の nodeId。並べる順に持つ
  members: string[]
}

// 部品の中身。node は常に group で、子孫は nodeId で識別する
export interface ComponentContent {
  node: SerializedObject
  width: number
  height: number
  thumbnail: string
}

// 同じ部品の、別の見た目（例: 通常 / 選択中）
export interface ComponentVariant extends ComponentContent {
  id: string
  name: string
}

// 登録済みコンポーネント。中身そのものが、最初の見た目になる
export interface ComponentDefinition extends ComponentContent {
  id: string
  name: string
  version: number
  lockAspect: boolean
  variants?: ComponentVariant[]
}

// 編集モード（インスタンスを展開し、完了時に元コンポーネントへ反映する）
export interface ComponentEditSession {
  componentId: string
  pageId: string
  // 編集開始前から canvas にあった要素。完了時に取り込まないよう区別する
  baselineIds: string[]
  // 編集を始めた部品の重なり順。描き足した後も、終わったらここへ戻す
  index?: number
  instance: InstancePlacement
  layerName: string
  layerParentId?: string | null
  // 編集しているバリアント（未指定は最初の見た目）
  variantId?: string
  // 編集を終えたときに加えるバリアントの名前。やめた場合は何も残らない
  newVariantName?: string
  // 編集のために一時的に置いたもの。終わったら片付ける
  isTemporary?: boolean
  // 編集を始める前に、まとめて選んでいた部品。終わったら選び直す
  selectedIds?: string[]
}

// 再構築しても引き継ぐ、インスタンス固有の配置情報
export interface InstancePlacement {
  id: string
  left: number
  top: number
  angle: number
  opacity: number
  flipX: boolean
  flipY: boolean
  variantId?: string
  lockAspect?: boolean
  overrides?: InstanceOverrides
  size?: InstanceSize
  styleScale?: number
  // 自動で並べる要素の上の書き込みを部品にしたものが、載っている要素の ID
  markOf?: string
}
