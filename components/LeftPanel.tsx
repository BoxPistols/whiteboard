'use client'

import { useCanvasStore } from '@/lib/store'
import type { LeftTab } from '@/lib/slices/panelSlice'
import { PANEL_LABELS } from '@/lib/editor/labels'
import AssetsPanel from './AssetsPanel'
import LayersPanel from './LayersPanel'
import TokensPanel from './TokensPanel'
import { ComponentIcon, LayersIcon, TokenIcon } from './icons'

const TABS = [
  { id: 'layers', label: PANEL_LABELS.layers, Icon: LayersIcon, Panel: LayersPanel },
  { id: 'assets', label: PANEL_LABELS.assets, Icon: ComponentIcon, Panel: AssetsPanel },
  { id: 'tokens', label: PANEL_LABELS.tokens, Icon: TokenIcon, Panel: TokensPanel },
] satisfies { id: LeftTab; [key: string]: unknown }[]

// 「何があるか（レイヤー）・何を使い回すか（アセット/トークン）」を左側にまとめる
export default function LeftPanel() {
  const leftTab = useCanvasStore((s) => s.leftTab)
  const setLeftTab = useCanvasStore((s) => s.setLeftTab)
  const active = TABS.find((t) => t.id === leftTab) ?? TABS[0]

  return (
    <div className="flex h-full w-full flex-col overflow-hidden border-r border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      <div
        role="tablist"
        aria-label={active.label}
        className="flex flex-shrink-0 gap-1 border-b border-gray-200 p-1.5 dark:border-gray-700"
      >
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`left-tab-${id}`}
            aria-selected={active.id === id}
            aria-controls="left-tabpanel"
            onClick={() => setLeftTab(id)}
            className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded px-1 py-1 text-xs ${
              active.id === id
                ? 'bg-gray-100 font-medium text-gray-900 dark:bg-gray-800 dark:text-gray-100'
                : 'text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800/60'
            }`}
          >
            <Icon size={16} />
            <span className="max-w-full truncate">{label}</span>
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="left-tabpanel"
        aria-labelledby={`left-tab-${active.id}`}
        className="min-h-0 flex-1"
      >
        <active.Panel />
      </div>
    </div>
  )
}
