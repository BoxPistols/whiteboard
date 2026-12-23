'use client'

import { useShallow } from 'zustand/react/shallow'
import { useCanvasStore } from '@/lib/store'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { listEditableNodes, type EditableNode } from '@/lib/components/nodePaths'
import { isTextNode } from '@/lib/text/textTypes'
import { parseColor } from '@/lib/colorUtils'
import { defaultNodeLabel, isPaintedWithFill } from '@/lib/components/nodeLabels'
import CommitTextInput from './CommitTextInput'
import PanelSection from './PanelSection'

const BUTTON_CLASS =
  'flex-1 rounded border border-gray-300 px-2 py-1.5 text-xs text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-100 dark:hover:bg-gray-800'

interface OverrideRowProps {
  item: EditableNode
}

// 1要素分の上書き（色と、文字を持つものは内容）
function OverrideRow({ item: { key: nodeKey, node } }: OverrideRowProps) {
  const setInstanceOverride = useCanvasStore((s) => s.setInstanceOverride)
  // 上書きのたびに selectedObjectProps が更新されるため、描画時に選択要素から読めば最新になる
  const override = useCanvasStore((s) => s.fabricCanvas)?.getActiveObject()?.data?.overrides?.[
    nodeKey
  ]
  const key = isPaintedWithFill(node) ? 'fill' : 'stroke'
  const color = String(override?.[key] ?? node[key] ?? '#000000')
  const label = defaultNodeLabel(node)

  return (
    <li className="flex items-start gap-2">
      <input
        type="color"
        value={parseColor(color).hex}
        onChange={(e) => setInstanceOverride(nodeKey, { [key]: e.target.value })}
        aria-label={`${label}の色`}
        title={`${label}の色`}
        className="h-[26px] w-7 flex-shrink-0 cursor-pointer rounded border border-gray-300 bg-transparent p-0.5 dark:border-gray-600"
      />
      {isTextNode(node) || node.data?.label?.text ? (
        <CommitTextInput
          multiline
          label={label}
          value={override?.text ?? String(node.data?.label?.text ?? node.text ?? '')}
          onCommit={(text) => setInstanceOverride(nodeKey, { text })}
        />
      ) : (
        <span className="py-1 text-xs text-gray-700 dark:text-gray-300">{label}</span>
      )}
    </li>
  )
}

// インスタンス選択時の区画。元の編集・切り離しと、このインスタンスだけの上書きを扱う
export default function ComponentSection() {
  const { componentId, components, startEdit, detach, reset, isEditing } = useCanvasStore(
    useShallow((s) => ({
      componentId: s.selectedObjectProps?.componentId,
      components: s.components,
      startEdit: s.startComponentEdit,
      detach: s.detachInstance,
      reset: s.resetInstanceOverrides,
      isEditing: !!s.componentEdit,
    }))
  )
  const hasOverrides = useCanvasStore((s) => {
    const overrides = s.selectedObjectProps && s.fabricCanvas?.getActiveObject()?.data?.overrides
    return !!overrides && Object.keys(overrides).length > 0
  })
  const definition = components.find((c) => c.id === componentId)
  const nodes = definition ? listEditableNodes(definition.node) : []

  return (
    <PanelSection
      title={COMPONENT_LABELS.title}
      action={
        <span className="truncate text-xs text-gray-600 dark:text-gray-400">
          {definition?.name}
        </span>
      }
    >
      {!definition && (
        <p className="text-xs text-gray-600 dark:text-gray-400">{COMPONENT_LABELS.missing}</p>
      )}
      <div className="flex gap-1.5">
        {definition && (
          <button
            type="button"
            className={`${BUTTON_CLASS} disabled:opacity-50`}
            disabled={isEditing}
            onClick={() => void startEdit()}
            title={COMPONENT_LABELS.editLong}
          >
            {COMPONENT_LABELS.edit}
          </button>
        )}
        <button
          type="button"
          className={BUTTON_CLASS}
          onClick={detach}
          title={COMPONENT_LABELS.detachLong}
        >
          {COMPONENT_LABELS.detach}
        </button>
      </div>
      {nodes.length > 0 && (
        <>
          <div className="flex items-center justify-between pt-1">
            <h4 className="text-xs text-gray-600 dark:text-gray-400">
              {COMPONENT_LABELS.overrides}
            </h4>
            {hasOverrides && (
              <button
                type="button"
                onClick={() => void reset()}
                className="text-xs text-blue-600 hover:underline dark:text-blue-400"
              >
                {COMPONENT_LABELS.resetOverrides}
              </button>
            )}
          </div>
          <ul className="space-y-1.5">
            {nodes.map((item) => (
              <OverrideRow key={item.key} item={item} />
            ))}
          </ul>
        </>
      )}
    </PanelSection>
  )
}
