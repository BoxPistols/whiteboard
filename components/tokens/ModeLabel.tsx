import { MoonIcon, SunIcon } from '@/components/icons'
import { MODE_DARK, MODE_LIGHT } from '@/lib/tokens/tokenConstants'
import { getModeLabel, isBaseMode } from '@/lib/tokens/tokenNames'
import type { TokenMode } from '@/lib/tokens/tokenTypes'

const ICONS = { [MODE_LIGHT]: SunIcon, [MODE_DARK]: MoonIcon }

interface ModeLabelProps {
  mode: TokenMode
  // 狭い場所では、アイコンだけで示す
  isCompact?: boolean
}

// 「ライト」「ダーク」など、どの明るさのときの値か
export default function ModeLabel({ mode, isCompact }: ModeLabelProps) {
  const Icon = isBaseMode(mode.id) ? ICONS[mode.id] : null
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs text-sub">
      {Icon && <Icon size={14} className="flex-shrink-0" />}
      {!(isCompact && Icon) && <span className="truncate">{getModeLabel(mode)}</span>}
    </span>
  )
}
