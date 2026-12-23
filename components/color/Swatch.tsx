import { CheckIcon } from '@/components/icons'
import { COLOR_EDGE_CLASS } from '@/components/ui/styles'
import { tipProps } from '@/components/ui/tip'
import { keepBoardFocus } from '@/lib/dom/focus'
import { TRANSPARENT } from '@/lib/editor/swatches'
import { pickReadableTextColor } from '@/lib/label/shapeLabel'

interface SwatchProps {
  name: string
  color: string
  isSelected: boolean
  onSelect: () => void
}

// 色の見本。押すと、その色になる。
// 見本は小さく見せ、押せる範囲はまわりの余白まで広げる（となりの見本とは重ならない）
export default function Swatch({ name, color, isSelected, onSelect }: SwatchProps) {
  const isTransparent = color === TRANSPARENT
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={isSelected}
      onMouseDown={keepBoardFocus}
      onClick={onSelect}
      {...tipProps({ label: name })}
      className="group/swatch flex h-[2.125rem] w-full min-w-7 select-none items-center justify-center focus-visible:outline-none touch:h-11"
    >
      <span
        className={`relative flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md group-hover/swatch:ring-ink group-focus-visible/swatch:outline group-focus-visible/swatch:outline-2 group-focus-visible/swatch:outline-offset-1 group-focus-visible/swatch:outline-focus touch:h-9 touch:w-9 ${COLOR_EDGE_CLASS}`}
        style={isTransparent ? undefined : { backgroundColor: color }}
      >
        {isTransparent && (
          // 何も塗らないことを、斜線で示す
          <svg viewBox="0 0 28 28" className="h-full w-full text-danger" aria-hidden="true">
            <path d="M3 25L25 3" stroke="currentColor" strokeWidth="2" />
          </svg>
        )}
        {isSelected && (
          <span
            className={`absolute ${isTransparent ? 'text-ink' : ''}`}
            style={isTransparent ? undefined : { color: pickReadableTextColor(color, null) }}
          >
            <CheckIcon size={18} />
          </span>
        )}
      </span>
    </button>
  )
}
