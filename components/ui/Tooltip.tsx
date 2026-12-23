export type TipSide = 'top' | 'bottom'
export type TipAlign = 'start' | 'center' | 'end'

interface TooltipProps {
  label: string
  shortcut?: string
  side?: TipSide
  align?: TipAlign
}

const SIDE_CLASS: Record<TipSide, string> = {
  top: 'bottom-full mb-2',
  bottom: 'top-full mt-2',
}
const ALIGN_CLASS: Record<TipAlign, string> = {
  start: 'left-0',
  center: 'left-1/2 -translate-x-1/2',
  end: 'right-0',
}

// アイコンだけのボタンに添える説明とキー。`group/tip relative` を付けた親の中に置く。
// 名前はボタンの aria-label が伝えるため、読み上げからは外す
export default function Tooltip({ label, shortcut, side = 'top', align = 'center' }: TooltipProps) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none invisible absolute z-50 flex items-center gap-2 whitespace-nowrap rounded bg-ink px-2 py-1 text-xs font-normal text-panel opacity-0 transition-opacity duration-100 group-hover/tip:visible group-hover/tip:opacity-100 group-hover/tip:delay-300 group-focus-visible/tip:visible group-focus-visible/tip:opacity-100 touch:hidden ${SIDE_CLASS[side]} ${ALIGN_CLASS[align]}`}
    >
      {label}
      {shortcut && <kbd className="font-sans opacity-70">{shortcut}</kbd>}
    </span>
  )
}
