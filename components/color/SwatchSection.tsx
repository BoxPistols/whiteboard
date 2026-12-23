import type { ReactNode } from 'react'

interface SwatchSectionProps {
  title: string
  className?: string
  children: ReactNode
}

// 7つで1行。見本のまわりの余白の分だけ左右へ広げて、見本の端を、下の入力欄の端とそろえる
export const SWATCH_GRID_CLASS = '-mx-1 grid grid-cols-7'

// 見出しを付けた、色の見本の並び
export default function SwatchSection({ title, className = '', children }: SwatchSectionProps) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-sub">{title}</p>
      <div className={`${SWATCH_GRID_CLASS} ${className}`}>{children}</div>
    </div>
  )
}
