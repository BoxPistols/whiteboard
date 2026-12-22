'use client'

import { useState } from 'react'
import { PANEL_LABELS } from '@/lib/editor/labels'
import LeftPanel from './LeftPanel'
import PropertiesPanel from './PropertiesPanel'
import { LayersIcon, SlidersIcon, XIcon } from './icons'

type Sheet = 'left' | 'right'

const SHEETS = [
  { id: 'left', label: `${PANEL_LABELS.layers}・${PANEL_LABELS.assets}`, Icon: LayersIcon },
  { id: 'right', label: PANEL_LABELS.properties, Icon: SlidersIcon },
] as const

// 狭い画面では左右パネルを下から出すシートとして表示し、上半分でキャンバスを見ながら操作できるようにする
export default function MobilePanels() {
  const [sheet, setSheet] = useState<Sheet | null>(null)
  return (
    <div className="flex-shrink-0 border-t border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      {sheet && (
        <div className="h-[45vh] touch-pan-y">
          {sheet === 'left' ? <LeftPanel /> : <PropertiesPanel />}
        </div>
      )}
      <div className="flex border-t border-gray-200 pb-[env(safe-area-inset-bottom)] dark:border-gray-700">
        {SHEETS.map(({ id, label, Icon }) => {
          const isOpen = sheet === id
          return (
            <button
              key={id}
              type="button"
              aria-expanded={isOpen}
              onClick={() => setSheet(isOpen ? null : id)}
              className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 text-sm ${
                isOpen
                  ? 'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100'
                  : 'text-gray-700 dark:text-gray-300'
              }`}
            >
              {isOpen ? <XIcon size={18} /> : <Icon size={18} />}
              {isOpen ? PANEL_LABELS.close : label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
