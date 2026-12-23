import { tipProps } from '@/components/ui/tip'
import { keepBoardFocus } from '@/lib/dom/focus'
import { TRANSPARENT } from '@/lib/editor/swatches'

interface SwatchProps {
  name: string
  color: string
  isSelected: boolean
  onSelect: () => void
}

// 色の見本。押すと、その色になる
export default function Swatch({ name, color, isSelected, onSelect }: SwatchProps) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={isSelected}
      onMouseDown={keepBoardFocus}
      onClick={onSelect}
      {...tipProps({ label: name })}
      className={`relative h-7 w-7 flex-shrink-0 select-none overflow-hidden rounded-md ring-inset ring-ink/20 hover:ring-ink/50 touch:h-9 touch:w-9 ${
        isSelected ? 'outline outline-2 outline-offset-1 outline-accent' : ''
      } ring-1`}
      style={color === TRANSPARENT ? undefined : { backgroundColor: color }}
    >
      {color === TRANSPARENT && (
        // 何も塗らないことを、斜線で示す
        <svg viewBox="0 0 28 28" className="h-full w-full text-danger" aria-hidden="true">
          <path d="M3 25L25 3" stroke="currentColor" strokeWidth="2" />
        </svg>
      )}
    </button>
  )
}
