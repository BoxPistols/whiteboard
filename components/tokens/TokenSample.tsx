import { TextIcon } from '@/components/icons'
import { COLOR_EDGE_CLASS } from '@/components/ui/styles'
import { toNumber } from '@/lib/tokens/tokenValues'
import type { TokenUsage } from '@/lib/tokens/tokenConstants'
import type { TokenValue } from '@/lib/tokens/tokenTypes'

const SIZE = 16
const MAX_LINE = 10
// この大きさの文字で、見本がちょうどいっぱいになる
const FULL_FONT_SIZE = 40
const MIN_FONT_ICON = 8

interface TokenSampleProps {
  usage: TokenUsage
  value: TokenValue
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

// 値を形で見せる 16px の見本（色の丸・角の丸み・線の太さ・文字の大きさ）
export default function TokenSample({ usage, value }: TokenSampleProps) {
  if (usage === 'color') {
    return (
      <span
        className={`h-4 w-4 flex-shrink-0 rounded-full ${COLOR_EDGE_CLASS}`}
        style={{ backgroundColor: String(value) }}
      />
    )
  }
  const size = toNumber(value)
  if (usage === 'radius') {
    return (
      <span
        className="h-4 w-4 flex-shrink-0 border-l-2 border-t-2 border-current"
        style={{ borderTopLeftRadius: clamp(size, 0, SIZE) }}
      />
    )
  }
  return (
    <span className="flex h-4 w-4 flex-shrink-0 items-center justify-center">
      {usage === 'border' ? (
        <span
          className="w-4 rounded-full bg-current"
          style={{ height: clamp(size, 0, MAX_LINE) }}
        />
      ) : (
        // そのまま縮めると小さい文字どうしの差が見えないため、差をゆるめて描く
        <TextIcon
          size={clamp(SIZE * Math.sqrt(Math.max(size, 0) / FULL_FONT_SIZE), MIN_FONT_ICON, SIZE)}
        />
      )}
    </span>
  )
}
