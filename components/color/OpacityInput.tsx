import NumberInput from '@/components/ui/NumberInput'
import { hexToRgba, parseColor } from '@/lib/colorUtils'
import { TRANSPARENT } from '@/lib/editor/swatches'

export interface MixedColorProps {
  // 色が要素ごとに違っても、透け具合（0〜1）がそろっているときの、その値
  sharedAlpha?: number
  // 色が要素ごとに違うときに、要素ごとの色のまま変える
  onAdjust?: (change: (color: string) => string) => void
}

interface OpacityInputProps extends MixedColorProps {
  label: string
  // 選んだ要素ごとに違うときは undefined
  value: string | undefined
  onChange: (color: string) => void
  className?: string
}

export const toColor = (hex: string, percent: number): string =>
  percent >= 100 ? hex : hexToRgba(hex, percent / 100)

export const isEmptyColor = (color: string | undefined): boolean =>
  color === TRANSPARENT || color === ''

const percentOf = (color: string): number => Math.round(parseColor(color).alpha * 100)

// 塗っていないものは、そのままにする
const fade = (color: string, toPercent: (current: number) => number): string =>
  isEmptyColor(color) ? color : toColor(parseColor(color).hex, toPercent(percentOf(color)))

// 色の透け具合。色が要素ごとに違うときは、それぞれの色のまま変える
export default function OpacityInput({
  label,
  value,
  onChange,
  sharedAlpha,
  onAdjust,
  className,
}: OpacityInputProps) {
  const isMixed = value === undefined
  const mixedPercent = sharedAlpha === undefined ? undefined : Math.round(sharedAlpha * 100)
  return (
    <NumberInput
      label={label}
      value={isMixed ? mixedPercent : percentOf(value)}
      onChange={(percent) =>
        isMixed
          ? onAdjust?.((color) => fade(color, () => percent))
          : !isEmptyColor(value) && onChange(toColor(parseColor(value).hex, percent))
      }
      onStep={(step) => onAdjust?.((color) => fade(color, step))}
      min={0}
      max={100}
      unit="%"
      className={className}
    />
  )
}
