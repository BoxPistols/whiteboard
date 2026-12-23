'use client'

import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useCanvasStore } from '@/lib/store'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { COMPONENT_DRAG_TYPE, COMPONENT_LABELS } from '@/lib/components/componentConstants'
import MenuButton from './ui/MenuButton'
import TextInput from './ui/TextInput'
import { ComponentIcon, MoreIcon } from './icons'

// 検索欄を出し始める件数
const SEARCH_THRESHOLD = 7

interface ComponentCardProps {
  component: ComponentDefinition
}

function ComponentCard({ component }: ComponentCardProps) {
  const { insertInstance, renameComponent, removeComponent, startComponentEdit, background } =
    useCanvasStore(
      useShallow((s) => ({
        insertInstance: s.insertInstance,
        renameComponent: s.renameComponent,
        removeComponent: s.removeComponent,
        startComponentEdit: s.startComponentEdit,
        background: s.canvasBackground,
      }))
    )
  const [isRenaming, setIsRenaming] = useState(false)
  const { id, name, thumbnail } = component

  return (
    <li className="min-w-0">
      <button
        type="button"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(COMPONENT_DRAG_TYPE, id)
          e.dataTransfer.effectAllowed = 'copy'
        }}
        onClick={() => void insertInstance(id)}
        title={`${name}（${COMPONENT_LABELS.insertHint}）`}
        aria-label={`${name}を配置`}
        style={{ backgroundColor: background }}
        className="flex aspect-square w-full items-center justify-center rounded border border-gray-200 p-3 hover:border-gray-400 dark:border-gray-700 dark:hover:border-gray-500"
      >
        {/* 登録時に作る小さな data URL のため、next/image の最適化は不要 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbnail} alt="" draggable={false} className="max-h-full max-w-full" />
      </button>
      <div className="mt-1 flex items-center gap-1">
        {isRenaming ? (
          <TextInput
            value={name}
            label={COMPONENT_LABELS.rename}
            isAutoFocus
            onCancel={() => setIsRenaming(false)}
            onCommit={(next) => {
              if (next.trim()) renameComponent(id, next.trim())
              setIsRenaming(false)
            }}
          />
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-xs text-gray-900 dark:text-gray-100">
              {name}
            </span>
            <MenuButton
              label={`${name}${COMPONENT_LABELS.actions}`}
              getGroups={() => [
                [
                  { id: 'edit', label: COMPONENT_LABELS.edit },
                  { id: 'rename', label: COMPONENT_LABELS.rename },
                ],
                [{ id: 'remove', label: COMPONENT_LABELS.remove, isDanger: true }],
              ]}
              onSelect={(action) => {
                if (action === 'edit') void startComponentEdit(id)
                else if (action === 'rename') setIsRenaming(true)
                else if (window.confirm(`${name}${COMPONENT_LABELS.removeConfirm}`)) {
                  removeComponent(id)
                }
              }}
              size="sm"
              align="end"
            >
              <MoreIcon size={16} />
            </MenuButton>
          </>
        )}
      </div>
    </li>
  )
}

// 登録済みコンポーネントの一覧。クリックかドラッグでキャンバスに配置する
export default function AssetsPanel() {
  const components = useCanvasStore((s) => s.components)
  const canCreate = useCanvasStore((s) => !!s.selectedObjectProps && !s.componentEdit)
  const isInstanceSelected = useCanvasStore((s) => !!s.selectedObjectProps?.componentId)
  const createComponent = useCanvasStore((s) => s.createComponentFromSelection)
  const [query, setQuery] = useState('')
  const keyword = query.trim().toLowerCase()
  const visible = components.filter((c) => c.name.toLowerCase().includes(keyword))

  return (
    <div className="flex h-full flex-col p-3">
      <button
        type="button"
        onClick={() => void createComponent()}
        disabled={!canCreate || isInstanceSelected}
        className="mb-3 flex w-full items-center justify-center gap-2 rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:text-gray-100 dark:hover:bg-gray-800"
      >
        <ComponentIcon size={16} />
        {COMPONENT_LABELS.create}
      </button>
      {components.length >= SEARCH_THRESHOLD && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={COMPONENT_LABELS.search}
          aria-label={COMPONENT_LABELS.search}
          className="mb-3 w-full rounded border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
        />
      )}
      {visible.length === 0 ? (
        <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-400">
          {components.length === 0 ? COMPONENT_LABELS.empty : COMPONENT_LABELS.noMatch}
        </p>
      ) : (
        <ul className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-3 overflow-y-auto">
          {visible.map((c) => (
            <ComponentCard key={c.id} component={c} />
          ))}
        </ul>
      )}
    </div>
  )
}
