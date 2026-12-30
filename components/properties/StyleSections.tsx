'use client'

import ColorButton from '@/components/color/ColorButton'
import { HEAD_OPTIONS } from '@/components/controls/HeadsControl'
import MosaicControl from '@/components/controls/MosaicControl'
import { DASH_OPTIONS, LINE_SHAPE_OPTIONS } from '@/components/controls/StrokeControl'
import {
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  TEXT_ALIGN_OPTIONS,
} from '@/components/controls/TextControls'
import { BoldIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import PanelSection from '@/components/ui/PanelSection'
import Segmented from '@/components/ui/Segmented'
import { useShortcutText } from '@/hooks/useShortcutText'
import { PANEL_LABELS, STYLE_LABELS } from '@/lib/editor/labels'
import { eachColor, hasValue, sharedValue } from '@/lib/editor/selectionValues'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'
import ColorRow from './ColorRow'
import NumberRow from './NumberRow'
import TokenButton from './TokenButton'

const MAX_STROKE_WIDTH = 100

interface SectionProps {
  props: ObjectProperties
}

const useStyle = () => ({
  update: useCanvasStore((s) => s.updateObjectProperty),
  bind: useCanvasStore((s) => s.bindObjectProperty),
})

export function MosaicSection({ props }: SectionProps) {
  const { update } = useStyle()
  if (!hasValue(props, 'mosaicSize')) return null
  return (
    <PanelSection title={STYLE_LABELS.mosaic}>
      <MosaicControl
        value={sharedValue(props, 'mosaicSize')}
        onChange={(size) => update('mosaicSize', size)}
      />
      <p className="text-xs text-sub">{STYLE_LABELS.mosaicHint}</p>
    </PanelSection>
  )
}

export function FillSection({ props }: SectionProps) {
  const { update, bind } = useStyle()
  if (!hasValue(props, 'fill')) return null
  const isSticky = props.kind === 'sticky'
  return (
    <PanelSection title={PANEL_LABELS.fill} action={!isSticky && <TokenButton prop="fill" />}>
      <ColorRow
        label={STYLE_LABELS.fill}
        variant={isSticky ? 'sticky' : 'basic'}
        value={sharedValue(props, 'fill')}
        onChange={(color) => update('fill', color)}
        sharedAlpha={props.sharedAlphas?.fill}
        onAdjust={(change) => update('fill', eachColor(change))}
        onTokenSelect={isSticky ? undefined : (id) => bind('fill', id)}
        boundTokenId={props.tokenRefs?.fill}
      />
    </PanelSection>
  )
}

export function StrokeSection({ props }: SectionProps) {
  const { update, bind } = useStyle()
  if (!hasValue(props, 'stroke') && !hasValue(props, 'strokeWidth')) return null
  const isDashed = sharedValue(props, 'isDashed')
  const isLine = props.kind === 'linear' || props.kind === 'pen'
  return (
    <PanelSection title={PANEL_LABELS.stroke} action={<TokenButton prop="stroke" />}>
      <ColorRow
        label={STYLE_LABELS.stroke}
        face={isLine ? 'fill' : 'stroke'}
        hasTransparent={!isLine}
        value={sharedValue(props, 'stroke')}
        onChange={(color) => update('stroke', color)}
        sharedAlpha={props.sharedAlphas?.stroke}
        onAdjust={(change) => update('stroke', eachColor(change))}
        onTokenSelect={(id) => bind('stroke', id)}
        boundTokenId={props.tokenRefs?.stroke}
      />
      <NumberRow
        label={STYLE_LABELS.lineWidth}
        prop="strokeWidth"
        props={props}
        min={0}
        max={MAX_STROKE_WIDTH}
      />
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <Segmented
          label={STYLE_LABELS.lineStyle}
          options={DASH_OPTIONS}
          value={isDashed === undefined ? undefined : isDashed ? 'dashed' : 'solid'}
          onChange={(next) => update('isDashed', next === 'dashed')}
        />
        {hasValue(props, 'lineShape') && (
          <Segmented
            label={STYLE_LABELS.lineShape}
            options={LINE_SHAPE_OPTIONS}
            value={sharedValue(props, 'lineShape')}
            onChange={(shape) => update('lineShape', shape)}
          />
        )}
        {hasValue(props, 'heads') && (
          <Segmented
            label={STYLE_LABELS.heads}
            options={HEAD_OPTIONS}
            value={sharedValue(props, 'heads')}
            onChange={(heads) => update('heads', heads)}
          />
        )}
      </div>
    </PanelSection>
  )
}

export function TextSection({ props }: SectionProps) {
  const { update, bind } = useStyle()
  const textOf = useShortcutText()
  if (!hasValue(props, 'fontSize')) return null
  const isBold = !!sharedValue(props, 'bold')
  return (
    <PanelSection title={PANEL_LABELS.text} action={<TokenButton prop="textFill" />}>
      <ColorRow
        label={STYLE_LABELS.textFill}
        face="text"
        hasTransparent={false}
        value={sharedValue(props, 'textFill')}
        onChange={(color) => update('textFill', color)}
        sharedAlpha={props.sharedAlphas?.textFill}
        onAdjust={(change) => update('textFill', eachColor(change))}
        onTokenSelect={(id) => bind('textFill', id)}
        boundTokenId={props.tokenRefs?.textFill}
      />
      <NumberRow
        label={STYLE_LABELS.textSize}
        prop="fontSize"
        props={props}
        min={MIN_FONT_SIZE}
        max={MAX_FONT_SIZE}
      />
      <div className="flex items-center justify-between gap-1.5">
        <IconButton
          label={STYLE_LABELS.bold}
          shortcut={textOf('toggleBold').keys}
          isActive={isBold}
          tipAlign="start"
          onClick={() => update('bold', !isBold)}
        >
          <BoldIcon size={18} />
        </IconButton>
        <Segmented
          label={STYLE_LABELS.textAlign}
          options={TEXT_ALIGN_OPTIONS}
          value={sharedValue(props, 'textAlign')}
          onChange={(align) => update('textAlign', align)}
        />
      </div>
    </PanelSection>
  )
}

// グループの中の色を、使われている色ごとにまとめて差し替える
export function GroupColorsSection({ props }: SectionProps) {
  const replaceGroupColor = useCanvasStore((s) => s.replaceGroupColor)
  const { groupColors = [] } = props
  if (groupColors.length === 0) return null
  return (
    <PanelSection title={PANEL_LABELS.groupColors}>
      <div className="flex flex-wrap gap-0.5">
        {groupColors.map((color, i) => (
          <ColorButton
            // 色を変えても、開いている小窓が閉じないように、並び順で見分ける
            key={i}
            label={`${STYLE_LABELS.color} ${i + 1}`}
            side="bottom"
            value={color}
            onChange={(next) => replaceGroupColor(color, next)}
          />
        ))}
      </div>
    </PanelSection>
  )
}
