'use client'

import { keepBoardFocus } from '@/lib/dom/focus'
import { PANEL_LABELS } from '@/lib/editor/labels'
import type { LeftTab } from '@/lib/slices/panelSlice'
import { useCanvasStore } from '@/lib/store'
import AssetsPanel from './AssetsPanel'
import LayersPanel from './LayersPanel'
import TokensPanel from './TokensPanel'

const TABS = [
  { id: 'layers', label: PANEL_LABELS.layers, Panel: LayersPanel },
  { id: 'assets', label: PANEL_LABELS.assets, Panel: AssetsPanel },
  { id: 'tokens', label: PANEL_LABELS.tokens, Panel: TokensPanel },
] satisfies { id: LeftTab; [key: string]: unknown }[]

// 「何があるか（レイヤー）」と「何を使い回すか（部品・トークン）」を切り替えて見せる
export default function LeftPanel() {
  const leftTab = useCanvasStore((s) => s.leftTab)
  const setLeftTab = useCanvasStore((s) => s.setLeftTab)
  const active = TABS.find((t) => t.id === leftTab) ?? TABS[0]

  // 矢印キーでタブを移る
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = TABS[(TABS.indexOf(active) + step + TABS.length) % TABS.length]
    setLeftTab(next.id)
    document.getElementById(`left-tab-${next.id}`)?.focus()
  }

  return (
    <div className="flex h-full flex-col">
      <div
        role="tablist"
        aria-label={PANEL_LABELS.leftPanel}
        onKeyDown={handleKeyDown}
        className="flex flex-shrink-0 gap-1 border-b border-line px-2 pb-1.5 pt-0.5 [container-type:inline-size] max-lg:pr-14 max-lg:pt-1.5"
      >
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`left-tab-${id}`}
            aria-selected={active.id === id}
            aria-controls="left-tabpanel"
            tabIndex={active.id === id ? 0 : -1}
            onMouseDown={keepBoardFocus}
            onClick={() => setLeftTab(id)}
            className={`h-8 whitespace-nowrap rounded-md px-2.5 text-sm [@container_(max-width:13rem)]:px-1 touch:h-11 ${
              active.id === id ? 'bg-hover font-medium text-ink' : 'text-sub hover:text-ink'
            }`}
          >
            {label}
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
