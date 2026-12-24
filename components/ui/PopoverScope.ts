import { createContext } from 'react'
import type { AnchorRect } from '@/lib/dom/placement'

interface PopoverScopeValue {
  // 小窓で隠したくない範囲（変えている要素が、画面のどこに見えているか）
  getAvoid: () => AnchorRect | null
  // 小窓がはみ出してよい範囲。指定が無ければ、画面の見えている範囲
  getBounds?: () => AnchorRect
  // 小窓を出したあとも隠れているときに、見える所へ出す。
  // 開いている間は、小窓も「ボードを隠すもの」として数える
  reveal?: () => void
}

// この中のボタンから開く小窓に、置き方の条件を渡す。
// 小窓は body の直下に出るが、文脈は元の場所から届く
export const PopoverScope = createContext<PopoverScopeValue | null>(null)
