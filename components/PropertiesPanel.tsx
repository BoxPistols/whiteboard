'use client'

import type { ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useCanvasStore } from '@/lib/store'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import ColorField from './ColorField'
import ComponentSection from './ComponentSection'
import NumberInput from './NumberInput'
import PanelSection from './PanelSection'
import TokenBindingButton from './TokenBindingButton'
import { ComponentIcon, LinkIcon, RotationIcon, UnlinkIcon } from './icons'

interface NumberFieldProps {
  label: string
  // 入力欄の左に出す短い記号やアイコン
  mark: ReactNode
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
}

function NumberField({ label, mark, value, onChange, min, max }: NumberFieldProps) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-1" title={label}>
      <span className="flex w-5 flex-shrink-0 justify-center text-xs text-gray-600 dark:text-gray-400">
        {mark}
      </span>
      <NumberInput
        value={Math.round(value)}
        onValueChange={onChange}
        min={min}
        max={max}
        aria-label={label}
      />
    </label>
  )
}

interface SizeRowProps {
  label: string
  prop: 'cornerRadius' | 'strokeWidth' | 'fontSize'
  value: number
  min: number
  max: number
}

// 数値を直接入れるか、トークンを紐付けるかを選べる行
function SizeRow({ label, prop, value, min, max }: SizeRowProps) {
  const update = useCanvasStore((s) => s.updateObjectProperty)
  const boundTokenId = useCanvasStore((s) => s.selectedObjectProps?.tokenRefs?.[prop])
  return (
    <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
      <span className="flex-1">{label}</span>
      <div className="w-16">
        <NumberInput
          value={Math.round(value)}
          onValueChange={(v) => update(prop, v)}
          min={min}
          max={max}
          aria-label={label}
        />
      </div>
      <TokenBindingButton prop={prop} boundTokenId={boundTokenId} />
    </div>
  )
}

// 位置・寸法・回転・角丸
function LayoutSection() {
  const { props, update, setLockAspect } = useCanvasStore(
    useShallow((s) => ({
      props: s.selectedObjectProps,
      update: s.updateObjectProperty,
      setLockAspect: s.setLockAspect,
    }))
  )
  if (!props) return null
  const { left, top, width, height, angle, cornerRadius, isLinear, lockAspect } = props
  const hasLayout = left !== undefined && top !== undefined
  if (!hasLayout && cornerRadius === undefined) return null
  const AspectIcon = lockAspect ? LinkIcon : UnlinkIcon
  const aspectLabel = lockAspect ? PANEL_LABELS.unlockAspect : PANEL_LABELS.lockAspect

  return (
    <PanelSection title={PANEL_LABELS.layout}>
      {hasLayout && (
        <div className="flex gap-2">
          <NumberField label="X" mark="X" value={left} onChange={(v) => update('left', v)} />
          <NumberField label="Y" mark="Y" value={top} onChange={(v) => update('top', v)} />
          <span className="w-6 flex-shrink-0" />
        </div>
      )}
      {width !== undefined && (
        <div className="flex gap-2">
          <NumberField
            label={isLinear ? PANEL_LABELS.length : PANEL_LABELS.width}
            mark={isLinear ? 'L' : 'W'}
            value={width}
            onChange={(v) => update('width', v)}
            min={1}
          />
          {height !== undefined ? (
            <NumberField
              label={PANEL_LABELS.height}
              mark="H"
              value={height}
              onChange={(v) => update('height', v)}
              min={1}
            />
          ) : (
            <span className="flex-1" />
          )}
          {height !== undefined && lockAspect !== undefined ? (
            <button
              type="button"
              onClick={() => setLockAspect(!lockAspect)}
              aria-pressed={lockAspect}
              title={aspectLabel}
              aria-label={PANEL_LABELS.lockAspect}
              className={`flex w-6 flex-shrink-0 items-center justify-center rounded ${
                lockAspect
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400'
                  : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
              }`}
            >
              <AspectIcon size={14} />
            </button>
          ) : (
            <span className="w-6 flex-shrink-0" />
          )}
        </div>
      )}
      <div className="flex gap-2">
        {angle !== undefined && (
          <NumberField
            label={PANEL_LABELS.rotation}
            mark={<RotationIcon size={14} />}
            value={angle}
            onChange={(v) => update('angle', v)}
          />
        )}
        <span className="flex-1" />
        <span className="w-6 flex-shrink-0" />
      </div>
      {cornerRadius !== undefined && (
        <SizeRow
          label={PANEL_LABELS.cornerRadius}
          prop="cornerRadius"
          value={cornerRadius}
          min={0}
          max={9999}
        />
      )}
    </PanelSection>
  )
}

function FillSection() {
  const props = useCanvasStore((s) => s.selectedObjectProps)
  const update = useCanvasStore((s) => s.updateObjectProperty)
  // 矢印は軸と矢じりを同じ色で扱うため、線の区画だけに出す
  if (!props || props.isArrow || props.fill === undefined) return null
  return (
    <PanelSection
      title={PANEL_LABELS.fill}
      action={<TokenBindingButton prop="fill" boundTokenId={props.tokenRefs?.fill} />}
    >
      <ColorField
        label={PANEL_LABELS.fill}
        value={props.fill}
        onChange={(v) => update('fill', v)}
      />
    </PanelSection>
  )
}

function StrokeSection() {
  const props = useCanvasStore((s) => s.selectedObjectProps)
  const update = useCanvasStore((s) => s.updateObjectProperty)
  if (!props || (props.stroke === undefined && props.strokeWidth === undefined)) return null
  // 文字は縁取りの色を持たないことが多いので、その場合は区画ごと出さない
  if (props.fontSize !== undefined && !props.stroke) return null
  return (
    <PanelSection
      title={PANEL_LABELS.stroke}
      action={<TokenBindingButton prop="stroke" boundTokenId={props.tokenRefs?.stroke} />}
    >
      {props.stroke !== undefined && (
        <ColorField
          label={PANEL_LABELS.stroke}
          value={props.stroke}
          onChange={(v) => update('stroke', v)}
        />
      )}
      {props.strokeWidth !== undefined && (
        <SizeRow
          label={PANEL_LABELS.strokeWidth}
          prop="strokeWidth"
          value={props.strokeWidth}
          min={0}
          max={100}
        />
      )}
    </PanelSection>
  )
}

function TextSection() {
  const fontSize = useCanvasStore((s) => s.selectedObjectProps?.fontSize)
  if (fontSize === undefined) return null
  return (
    <PanelSection title={PANEL_LABELS.text}>
      <SizeRow label={PANEL_LABELS.fontSize} prop="fontSize" value={fontSize} min={1} max={400} />
    </PanelSection>
  )
}

function OpacitySection() {
  const opacity = useCanvasStore((s) => s.selectedObjectProps?.opacity)
  const update = useCanvasStore((s) => s.updateObjectProperty)
  if (opacity === undefined) return null
  return (
    <PanelSection
      title={PANEL_LABELS.opacity}
      action={
        <span className="text-xs tabular-nums text-gray-600 dark:text-gray-400">
          {Math.round(opacity * 100)}%
        </span>
      }
    >
      <input
        type="range"
        className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-gray-200 dark:bg-gray-700"
        value={opacity}
        onChange={(e) => update('opacity', parseFloat(e.target.value))}
        min={0}
        max={1}
        step={0.01}
        aria-label={PANEL_LABELS.opacity}
      />
    </PanelSection>
  )
}

// グループ内の色を、使われている色ごとにまとめて差し替える
function GroupColorsSection() {
  const colors = useCanvasStore((s) => s.selectedObjectProps?.groupColors)
  const replaceGroupColor = useCanvasStore((s) => s.replaceGroupColor)
  if (!colors?.length) return null
  return (
    <PanelSection title={PANEL_LABELS.groupColors}>
      {colors.map((color, i) => (
        <ColorField
          key={i}
          label={`${PANEL_LABELS.groupColors} ${i + 1}`}
          value={color}
          onChange={(next) => replaceGroupColor(color, next)}
        />
      ))}
    </PanelSection>
  )
}

export default function PropertiesPanel() {
  // 使用フィールドだけを購読し、無関係な状態変化（zoom/theme 等）での再描画を防ぐ
  const { selectedObjectId, hasProps, isInstance, isEditing, layerName, createComponent } =
    useCanvasStore(
      useShallow((s) => ({
        selectedObjectId: s.selectedObjectId,
        hasProps: !!s.selectedObjectProps,
        isInstance: !!s.selectedObjectProps?.componentId,
        isEditing: !!s.componentEdit,
        layerName: s.layers.find((l) => l.objectId === s.selectedObjectId)?.name,
        createComponent: s.createComponentFromSelection,
      }))
    )

  return (
    <div className="flex h-full w-full flex-col overflow-hidden border-l border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      <div className="flex min-h-[44px] flex-shrink-0 items-center gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-700">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-gray-100">
          {(hasProps && layerName) || PANEL_LABELS.properties}
        </h2>
        {selectedObjectId && hasProps && !isInstance && (
          <button
            type="button"
            onClick={() => void createComponent()}
            disabled={isEditing}
            title={`${COMPONENT_LABELS.create} (⌥⌘K)`}
            aria-label={COMPONENT_LABELS.create}
            className="rounded p-1.5 text-gray-700 hover:bg-gray-100 disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <ComponentIcon size={16} />
          </button>
        )}
      </div>
      {!selectedObjectId || !hasProps ? (
        <p className="p-3 text-xs text-gray-600 dark:text-gray-400">{PANEL_LABELS.selectHint}</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {isInstance && <ComponentSection key={selectedObjectId} />}
          <LayoutSection />
          <OpacitySection />
          <FillSection />
          <StrokeSection />
          <TextSection />
          <GroupColorsSection />
        </div>
      )}
    </div>
  )
}
