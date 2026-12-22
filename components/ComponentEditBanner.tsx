'use client'

import { useCanvasStore } from '@/lib/store'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { ComponentIcon } from './icons'

// 元コンポーネントを編集している間、キャンバス上部に出す案内
export default function ComponentEditBanner() {
  const session = useCanvasStore((s) => s.componentEdit)
  const name = useCanvasStore(
    (s) => s.components.find((c) => c.id === s.componentEdit?.componentId)?.name
  )
  const finish = useCanvasStore((s) => s.finishComponentEdit)
  const cancel = useCanvasStore((s) => s.cancelComponentEdit)
  if (!session) return null

  return (
    <div
      role="status"
      className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex max-w-[calc(100%-24px)] items-center gap-3 rounded-lg border border-gray-200 bg-white py-2 pl-3 pr-2 shadow-lg dark:border-gray-700 dark:bg-gray-800"
    >
      <ComponentIcon size={16} className="flex-shrink-0 text-purple-600 dark:text-purple-400" />
      <div className="min-w-0 text-sm text-gray-900 dark:text-gray-100">
        <p className="truncate font-medium">
          {name}
          {COMPONENT_LABELS.editing}
        </p>
        <p className="hidden whitespace-nowrap text-xs text-gray-600 dark:text-gray-400 lg:block">
          {COMPONENT_LABELS.editingHint}
        </p>
      </div>
      <div className="flex flex-shrink-0 gap-1">
        <button
          onClick={() => void cancel()}
          className="rounded px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          {COMPONENT_LABELS.cancel}
        </button>
        <button
          onClick={() => void finish()}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          {COMPONENT_LABELS.done}
        </button>
      </div>
    </div>
  )
}
