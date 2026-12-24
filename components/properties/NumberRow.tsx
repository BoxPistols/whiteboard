'use client'

import NumberInput from '@/components/ui/NumberInput'
import { eachNumber, sharedValue } from '@/lib/editor/selectionValues'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'
import TokenButton from './TokenButton'

type SizeProp = 'cornerRadius' | 'strokeWidth' | 'fontSize'

interface NumberRowProps {
  label: string
  prop: SizeProp
  props: ObjectProperties
  min: number
  max: number
}

// 数値を直接入れるか、トークンに結び付けるかを選べる行
export default function NumberRow({ label, prop, props, min, max }: NumberRowProps) {
  const update = useCanvasStore((s) => s.updateObjectProperty)
  return (
    <div className="flex items-center gap-1.5">
      <span className="min-w-0 flex-1 truncate text-xs text-sub">{label}</span>
      <TokenButton prop={prop} />
      <NumberInput
        label={label}
        value={sharedValue(props, prop)}
        onChange={(value) => update(prop, value)}
        onStep={(step) => update(prop, eachNumber(step))}
        min={min}
        max={max}
        className="w-[4.25rem] flex-shrink-0"
      />
    </div>
  )
}
