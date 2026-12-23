import type { ComponentType } from 'react'
import { CornerIcon, SolidLineIcon, TextIcon, type IconProps } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { BINDABLE_PROP_LABELS, TOKEN_LABELS, type BindableProp } from '@/lib/tokens/tokenConstants'

// 名前が長くて並べられない項目は、アイコンで見せる
const ICONS: Partial<Record<BindableProp, ComponentType<IconProps>>> = {
  cornerRadius: CornerIcon,
  strokeWidth: SolidLineIcon,
  fontSize: TextIcon,
}

interface TargetSwitchProps {
  options: readonly BindableProp[]
  value: BindableProp
  onChange: (prop: BindableProp) => void
  // 選んでいる要素が持っている項目
  available: readonly BindableProp[]
}

// トークンを、要素のどこに当てるかの切り替え
export default function TargetSwitch({ options, value, onChange, available }: TargetSwitchProps) {
  return (
    <div role="group" aria-label={TOKEN_LABELS.applyTo} className="flex items-center gap-0.5">
      {options.map((prop) => {
        const Icon = ICONS[prop]
        return (
          <IconButton
            key={prop}
            label={BINDABLE_PROP_LABELS[prop]}
            size="sm"
            isActive={prop === value}
            disabled={!available.includes(prop)}
            hasTip={!!Icon}
            tipSide="bottom"
            tipAlign="end"
            onClick={() => onChange(prop)}
            className="px-1.5 text-sm"
          >
            {Icon ? <Icon size={16} /> : BINDABLE_PROP_LABELS[prop]}
          </IconButton>
        )
      })}
    </div>
  )
}
