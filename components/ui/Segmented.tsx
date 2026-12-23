import type { ComponentType } from 'react'
import type { IconProps } from '@/components/icons'
import IconButton from './IconButton'

interface SegmentedOption<T extends string | number> {
  value: T
  label: string
  Icon?: ComponentType<IconProps>
}

interface SegmentedProps<T extends string | number> {
  label: string
  options: readonly SegmentedOption<T>[]
  // 選んだ要素ごとに違うときは undefined（どれも選ばれていない見え方にする）
  value: T | undefined
  onChange: (value: T) => void
  size?: 'sm' | 'md'
}

// 並んだ選択肢から1つを選ぶ切り替え
export default function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  size = 'md',
}: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-0.5">
      {options.map(({ value: option, label: name, Icon }) => (
        <IconButton
          key={option}
          label={name}
          size={size}
          isActive={value === option}
          hasTip={!!Icon}
          onClick={() => onChange(option)}
          className={Icon ? '' : 'px-2.5 text-sm'}
        >
          {Icon ? <Icon size={18} /> : name}
        </IconButton>
      ))}
    </div>
  )
}
