'use client'

import ColorButton from '@/components/color/ColorButton'
import VariantControl from '@/components/controls/VariantControl'
import { EditIcon, UnlinkIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import PanelSection from '@/components/ui/PanelSection'
import TextInput from '@/components/ui/TextInput'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import type { InstanceOverrides } from '@/lib/components/componentTypes'
import { defaultNodeLabel, isPaintedWithFill } from '@/lib/components/nodeLabels'
import { listEditableNodes, type EditableNode } from '@/lib/components/nodePaths'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'
import { getActiveTarget } from '@/lib/text/editingOwner'
import { isTextNode } from '@/lib/text/textTypes'

interface OverrideRowProps {
  item: EditableNode
  overrides: InstanceOverrides
}

// 部品の中の要素1つ分の、ここだけの色と文字
function OverrideRow({ item: { key: nodeKey, node }, overrides }: OverrideRowProps) {
  const setInstanceOverride = useCanvasStore((s) => s.setInstanceOverride)
  const override = overrides[nodeKey]
  const isText = isTextNode(node)
  const key = isText || isPaintedWithFill(node) ? 'fill' : 'stroke'
  const label = defaultNodeLabel(node)
  const text = String(node.data?.label?.text ?? node.text ?? '')

  return (
    <li className="flex items-start gap-1.5">
      <ColorButton
        label={`${label}${COMPONENT_LABELS.colorOf}`}
        face={isText ? 'text' : key}
        side="bottom"
        align="end"
        value={String(override?.[key] ?? node[key] ?? '')}
        onChange={(color) => setInstanceOverride(nodeKey, { [key]: color })}
      />
      {isText || text ? (
        <TextInput
          isMultiline
          label={label}
          value={override?.text ?? text}
          onCommit={(next) => setInstanceOverride(nodeKey, { text: next })}
        />
      ) : (
        <span className="self-center text-sm text-sub">{label}</span>
      )}
    </li>
  )
}

interface ComponentSectionProps {
  props: ObjectProperties
}

// 部品を選んだときの区画。見た目の切り替え、元の部品の編集、ここだけの変更を扱う
export default function ComponentSection({ props }: ComponentSectionProps) {
  const { componentId, variantId } = props
  const definition = useCanvasStore((s) => s.components.find((c) => c.id === componentId))
  const isEditing = useCanvasStore((s) => !!s.componentEdit)
  const { startComponentEdit, detachInstance, resetInstanceOverrides } = useCanvasStore.getState()
  if (!componentId) return null

  // 上書きのたびに props が作り直されるため、描画時に選択中の要素から読めば最新になる
  const canvas = useCanvasStore.getState().fabricCanvas
  const overrides: InstanceOverrides = getActiveTarget(canvas)?.data?.overrides ?? {}
  const content = definition?.variants?.find((v) => v.id === variantId) ?? definition
  const nodes = content ? listEditableNodes(content.node) : []
  const hasOverrides = Object.keys(overrides).length > 0

  return (
    <>
      <PanelSection
        title={COMPONENT_LABELS.title}
        action={definition && <VariantControl componentId={componentId} variantId={variantId} />}
      >
        {!definition && <p className="text-sm text-sub">{COMPONENT_LABELS.missing}</p>}
        <div className="flex gap-1.5">
          {definition && (
            <Button
              className="flex-1"
              disabled={isEditing}
              title={COMPONENT_LABELS.editLong}
              onClick={() => void startComponentEdit()}
            >
              <EditIcon size={16} />
              {COMPONENT_LABELS.edit}
            </Button>
          )}
          <Button
            className="flex-1"
            title={COMPONENT_LABELS.detachLong}
            onClick={() => detachInstance()}
          >
            <UnlinkIcon size={16} />
            {COMPONENT_LABELS.detach}
          </Button>
        </div>
      </PanelSection>
      {nodes.length > 0 && (
        <PanelSection
          title={COMPONENT_LABELS.overrides}
          action={
            hasOverrides && (
              <Button
                variant="ghost"
                className="px-2"
                onClick={() => void resetInstanceOverrides()}
              >
                {COMPONENT_LABELS.resetOverrides}
              </Button>
            )
          }
        >
          <ul className="space-y-1.5">
            {nodes.map((item) => (
              <OverrideRow key={item.key} item={item} overrides={overrides} />
            ))}
          </ul>
        </PanelSection>
      )}
    </>
  )
}
