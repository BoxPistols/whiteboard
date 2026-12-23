'use client'

import ColorButton from '@/components/color/ColorButton'
import VariantControl from '@/components/controls/VariantControl'
import { EditIcon, UnlinkIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import PanelSection from '@/components/ui/PanelSection'
import TextInput from '@/components/ui/TextInput'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { resolveVariant } from '@/lib/components/instance'
import { readOverrideFields, type OverrideField } from '@/lib/components/overrideFields'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'
import { getActiveTarget } from '@/lib/text/editingOwner'

interface OverrideRowProps {
  field: OverrideField
}

// 部品の中の要素1つ分の、ここだけの色と文字
function OverrideRow({ field }: OverrideRowProps) {
  const { nodeKey, label, colors, text, isTextOnly } = field
  const setInstanceOverride = useCanvasStore((s) => s.setInstanceOverride)
  const input = text !== undefined && (
    <TextInput
      isMultiline
      label={label}
      value={text}
      onCommit={(next) => setInstanceOverride(nodeKey, { text: next })}
    />
  )

  return (
    <li className="space-y-1">
      <div className="flex items-start gap-1">
        {/* 文字だけの要素は、書いてある文字で見分けられるため、名前を出さずに1行に収める */}
        {isTextOnly ? (
          input
        ) : (
          <span className="min-w-0 flex-1 self-center truncate text-sm">{label}</span>
        )}
        {colors.map((color) => (
          <ColorButton
            key={color.key}
            label={`${label}${color.label}`}
            face={color.face}
            side="bottom"
            align="end"
            value={color.value}
            onChange={(next) => setInstanceOverride(nodeKey, { [color.key]: next })}
          />
        ))}
      </div>
      {!isTextOnly && input}
    </li>
  )
}

interface ComponentSectionProps {
  props: ObjectProperties
}

// 部品を選んだときの区画。見た目の切り替え、元の部品の編集、ここだけの変更を扱う。
// ここだけの変更は、1つを選んだときにだけ出す
export default function ComponentSection({ props }: ComponentSectionProps) {
  const { componentId, variantId, mixed, count = 1 } = props
  const definition = useCanvasStore((s) => s.components.find((c) => c.id === componentId))
  const isEditing = useCanvasStore((s) => !!s.componentEdit)
  if (!componentId) return null

  // 上書きや明暗の切り替えのたびに props が作り直されるため、描画時に選択中の要素から読めば最新になる
  const canvas = useCanvasStore.getState().fabricCanvas
  const fields =
    definition && count === 1
      ? readOverrideFields(resolveVariant(definition, variantId).node, getActiveTarget(canvas))
      : []
  // 出たり消えたりしても見出しの高さが変わらないよう、余白を打ち消す（下の欄を押し損ねないため）
  const reset = canRunCommand('resetInstance') && (
    <Button
      variant="link"
      className="-my-0.5 -mr-2 px-2 touch:-my-2"
      onClick={() => runCommand('resetInstance')}
    >
      {COMPONENT_LABELS.reset}
    </Button>
  )

  return (
    <>
      <PanelSection
        title={COMPONENT_LABELS.title}
        action={
          definition && (
            <VariantControl
              componentId={componentId}
              variantId={variantId}
              isMixed={mixed?.includes('variantId')}
            />
          )
        }
      >
        {!definition && <p className="text-sm text-sub">{COMPONENT_LABELS.missing}</p>}
        <div className="flex gap-1.5">
          {definition && (
            <Button
              className="flex-1"
              disabled={isEditing}
              title={COMPONENT_LABELS.editLong}
              onClick={() => runCommand('editComponent')}
            >
              <EditIcon size={16} />
              {COMPONENT_LABELS.edit}
            </Button>
          )}
          <Button
            className="flex-1"
            title={COMPONENT_LABELS.detachLong}
            onClick={() => runCommand('detachInstance')}
          >
            <UnlinkIcon size={16} />
            {COMPONENT_LABELS.detach}
          </Button>
        </div>
        {fields.length === 0 && reset}
      </PanelSection>
      {fields.length > 0 && (
        <PanelSection title={COMPONENT_LABELS.overrides} action={reset}>
          <ul className="space-y-2">
            {fields.map((field) => (
              <OverrideRow key={field.nodeKey} field={field} />
            ))}
          </ul>
        </PanelSection>
      )}
    </>
  )
}
