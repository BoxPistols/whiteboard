export type LayoutDirection = 'row' | 'column'
export type LayoutAlign = 'start' | 'center' | 'end'

// フレーム内の要素を自動で並べる設定（Figma のオートレイアウトの最小構成）
export interface FrameLayout {
  direction: LayoutDirection
  gap: number
  padding: number
  align: LayoutAlign
}
