'use client'

import type { ReactNode } from 'react'
import { AspectIcon, RotationIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import NumberInput from '@/components/ui/NumberInput'
import PanelSection from '@/components/ui/PanelSection'
import Switch from '@/components/ui/Switch'
import { PANEL_LABELS, SCALE_HINT, SCALE_LABEL } from '@/lib/editor/labels'
import { eachNumber, hasValue, sharedValue } from '@/lib/editor/selectionValues'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'
import NumberRow from './NumberRow'

const MAX_RADIUS = 9999

type NumberKey = 'left' | 'top' | 'width' | 'height' | 'angle'

interface GeometrySectionProps {
  props: ObjectProperties
}

// 位置・大きさ・回転・角丸・不透明度
export default function GeometrySection({ props }: GeometrySectionProps) {
  const update = useCanvasStore((s) => s.updateObjectProperty)
  const setLockAspect = useCanvasStore((s) => s.setLockAspect)
  const scaleMode = useCanvasStore((s) => s.scaleMode)
  const setScaleMode = useCanvasStore((s) => s.setScaleMode)
  const { isLinear, lockAspect, kind } = props
  const opacity = sharedValue(props, 'opacity')

  const renderField = (key: NumberKey, label: string, mark: ReactNode, min?: number) =>
    hasValue(props, key) && (
      <NumberInput
        label={label}
        mark={mark}
        value={props[key]}
        onChange={(value) => update(key, value)}
        min={min}
      />
    )

  return (
    <PanelSection
      title={PANEL_LABELS.position}
      action={
        !isLinear && (
          <IconButton
            label={PANEL_LABELS.lockAspect}
            size="sm"
            isActive={!!lockAspect}
            tipAlign="end"
            onClick={() => setLockAspect(!lockAspect)}
          >
            <AspectIcon size={16} />
          </IconButton>
        )
      }
    >
      <div className="grid grid-cols-2 gap-1.5 empty:hidden">
        {renderField('left', 'X', 'X')}
        {renderField('top', 'Y', 'Y')}
        {renderField(
          'width',
          isLinear ? PANEL_LABELS.length : PANEL_LABELS.width,
          isLinear ? PANEL_LABELS.length : 'W',
          1
        )}
        {renderField('height', PANEL_LABELS.height, 'H', 1)}
        {kind !== 'frame' &&
          renderField('angle', PANEL_LABELS.rotation, <RotationIcon size={14} />)}
      </div>
      {hasValue(props, 'cornerRadius') && (
        <NumberRow
          label={PANEL_LABELS.cornerRadius}
          prop="cornerRadius"
          props={props}
          min={0}
          max={MAX_RADIUS}
        />
      )}
      {hasValue(props, 'opacity') && (
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-xs text-sub">{PANEL_LABELS.opacity}</span>
          <NumberInput
            label={PANEL_LABELS.opacity}
            value={opacity === undefined ? undefined : Math.round(opacity * 100)}
            onChange={(percent) => update('opacity', percent / 100)}
            onStep={(step) =>
              update(
                'opacity',
                eachNumber((current) => step(Math.round(current * 100)) / 100)
              )
            }
            min={0}
            max={100}
            unit="%"
            className="w-[4.25rem] flex-shrink-0"
          />
        </div>
      )}
      {!isLinear && (
        <div title={SCALE_HINT}>
          <Switch label={SCALE_LABEL} isOn={scaleMode} onChange={setScaleMode} />
        </div>
      )}
    </PanelSection>
  )
}
