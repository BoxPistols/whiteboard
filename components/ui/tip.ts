import type { Placement } from '@/lib/dom/placement'

export type TipSide = Placement['side']
export type TipAlign = Placement['align']

interface TipOptions {
  label: string
  // 名前に添えるキー（例: ⌘Z）
  shortcut?: string
  side?: TipSide
  align?: TipAlign
}

// 絵だけの部品に添える、名前とキー。ここでは中身だけを付けておき、出すのは画面に1つだけ置く Tooltip が行う
export const tipProps = ({ label, shortcut, side, align }: TipOptions) => ({
  'data-tip': label,
  'data-tip-keys': shortcut,
  'data-tip-side': side,
  'data-tip-align': align,
})
