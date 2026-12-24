'use client'

import { BoldIcon, TextCenterIcon, TextLeftIcon, TextRightIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import NumberInput from '@/components/ui/NumberInput'
import PopoverButton from '@/components/ui/PopoverButton'
import Segmented from '@/components/ui/Segmented'
import { useShortcutText } from '@/hooks/useShortcutText'
import { PANEL_LABELS, STYLE_LABELS, TEXT_SIZE_LABELS } from '@/lib/editor/labels'
import type { PropertyChange } from '@/lib/editor/applyProperty'
import { eachNumber, hasValue, sharedValue } from '@/lib/editor/selectionValues'
import type { ObjectProperties } from '@/lib/store'

export const MIN_FONT_SIZE = 1
export const MAX_FONT_SIZE = 400

// よく使う大きさ
const SIZES = [
  { value: 14, label: TEXT_SIZE_LABELS.small },
  { value: 20, label: TEXT_SIZE_LABELS.medium },
  { value: 32, label: TEXT_SIZE_LABELS.large },
  { value: 56, label: TEXT_SIZE_LABELS.huge },
] as const

export const TEXT_ALIGN_OPTIONS = [
  { value: 'left', label: STYLE_LABELS.alignLeft, Icon: TextLeftIcon },
  { value: 'center', label: STYLE_LABELS.alignCenter, Icon: TextCenterIcon },
  { value: 'right', label: STYLE_LABELS.alignRight, Icon: TextRightIcon },
] as const

interface TextControlsProps {
  props: ObjectProperties
  onChange: (key: keyof ObjectProperties, value: PropertyChange) => void
}

// 文字の大きさ・太字・位置
export default function TextControls({ props, onChange }: TextControlsProps) {
  const size = sharedValue(props, 'fontSize')
  const align = sharedValue(props, 'textAlign')
  const isBold = sharedValue(props, 'bold')
  const textOf = useShortcutText()
  const { Icon: AlignIcon, label: alignName } =
    TEXT_ALIGN_OPTIONS.find((option) => option.value === align) ?? TEXT_ALIGN_OPTIONS[0]

  return (
    <>
      <PopoverButton
        label={STYLE_LABELS.textSize}
        value={size === undefined ? PANEL_LABELS.mixed : String(Math.round(size))}
        side="top"
        gap={12}
        className="px-1.5 text-sm tabular-nums"
        face={size === undefined ? '–' : Math.round(size)}
      >
        <div className="flex items-center gap-2">
          <Segmented
            label={STYLE_LABELS.textSize}
            options={SIZES}
            value={size === undefined ? undefined : Math.round(size)}
            onChange={(next) => onChange('fontSize', next)}
          />
          <NumberInput
            label={STYLE_LABELS.textSize}
            value={size === undefined ? undefined : Math.round(size)}
            onChange={(next) => onChange('fontSize', next)}
            onStep={(step) => onChange('fontSize', eachNumber(step))}
            min={MIN_FONT_SIZE}
            max={MAX_FONT_SIZE}
            className="w-16"
          />
        </div>
      </PopoverButton>
      {hasValue(props, 'bold') && (
        <IconButton
          label={STYLE_LABELS.bold}
          shortcut={textOf('toggleBold').keys}
          isActive={!!isBold}
          onClick={() => onChange('bold', !isBold)}
        >
          <BoldIcon size={18} />
        </IconButton>
      )}
      {hasValue(props, 'textAlign') && (
        <PopoverButton
          label={STYLE_LABELS.textAlign}
          value={align === undefined ? PANEL_LABELS.mixed : alignName}
          side="top"
          gap={12}
          face={<AlignIcon size={18} />}
        >
          <Segmented
            label={STYLE_LABELS.textAlign}
            options={TEXT_ALIGN_OPTIONS}
            value={align}
            onChange={(next) => onChange('textAlign', next)}
          />
        </PopoverButton>
      )}
    </>
  )
}
