import type { SerializedObject } from '../editor/objectGraph'

// インスタンスごとの上書き。要素の nodeId をキーに持つ
export interface NodeOverride {
  text?: string
  fill?: string
  stroke?: string
}
export type InstanceOverrides = Record<string, NodeOverride>

// 登録済みコンポーネント。node は常に group で、子孫は nodeId で識別する
export interface ComponentDefinition {
  id: string
  name: string
  version: number
  node: SerializedObject
  width: number
  height: number
  thumbnail: string
  lockAspect: boolean
}

// 編集モード（インスタンスを展開し、完了時に元コンポーネントへ反映する）
export interface ComponentEditSession {
  componentId: string
  pageId: string
  // 編集開始前から canvas にあった要素。完了時に取り込まないよう区別する
  baselineIds: string[]
  instance: InstancePlacement
  layerName: string
  layerParentId?: string | null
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
  lockAspect?: boolean
  overrides?: InstanceOverrides
  size?: { width: number; height: number }
  styleScale?: number
}
