'use client'

import type { ComponentType } from 'react'
import { ArrowIcon, RectangleIcon, StickyIcon, TextIcon, type IconProps } from '@/components/icons'
import { useIsGuideVisible } from '@/hooks/useIsGuideVisible'
import { useShortcutText } from '@/hooks/useShortcutText'
import { keepBoardFocus } from '@/lib/dom/focus'
import { GUIDE_LABELS } from '@/lib/editor/labels'
import { insertStarter, type StarterTool } from '@/lib/editor/starters'
import { useCanvasStore } from '@/lib/store'

const STARTERS: { tool: StarterTool; Icon: ComponentType<IconProps> }[] = [
  { tool: 'sticky', Icon: StickyIcon },
  { tool: 'rectangle', Icon: RectangleIcon },
  { tool: 'arrow', Icon: ArrowIcon },
  { tool: 'text', Icon: TextIcon },
]

const Key = ({ children }: { children: string }) => (
  <kbd className="rounded border border-line bg-raised px-1.5 py-0.5 font-sans">{children}</kbd>
)

// 何も置いていないボードの中央に出す案内。押すと、その場に最初の要素が置かれる
export default function EmptyGuide() {
  const canvas = useCanvasStore((s) => s.fabricCanvas)
  const isVisible = useIsGuideVisible()
  const textOf = useShortcutText()
  if (!canvas || !isVisible) return null

  return (
    <section
      aria-label={GUIDE_LABELS.title}
      className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-5 px-2 pb-16 pt-14 [container-type:size]"
    >
      {/* 横に4つ並ばない幅では2つずつ、高さも足りないときは縮めて1列にする */}
      <div className="grid w-full max-w-[22.25rem] grid-cols-4 justify-items-center gap-3 [@container_(max-width:21.4rem)_and_(min-height:22rem)]:max-w-[10.75rem] [@container_(max-width:21.4rem)_and_(min-height:22rem)]:grid-cols-2">
        {STARTERS.map(({ tool, Icon }) => {
          const { label, keys } = textOf(`setTool:${tool}`)
          return (
            <button
              key={tool}
              type="button"
              onMouseDown={keepBoardFocus}
              onClick={() => insertStarter(canvas, tool)}
              className="pointer-events-auto flex h-20 w-full max-w-20 touch-manipulation flex-col items-center justify-center gap-1 rounded-xl border border-line bg-raised text-ink hover:border-accent hover:text-accent-ink"
            >
              <Icon size={24} />
              <span className="text-xs">
                {label}
                {keys && <span className="ml-1 text-sub touch:hidden">{keys}</span>}
              </span>
            </button>
          )
        })}
      </div>
      {/* 高さの足りない画面では、カードだけを見せる */}
      <ul className="flex flex-col items-center gap-2 text-xs text-sub [@container_(max-height:18rem)]:hidden">
        <li className="touch:hidden">{GUIDE_LABELS.write}</li>
        <li className="flex items-center gap-1.5 touch:hidden">
          <Key>Space</Key>
          <span>+ {GUIDE_LABELS.pan}</span>
        </li>
        <li className="hidden touch:block">{GUIDE_LABELS.writeTouch}</li>
        <li className="hidden touch:block">{GUIDE_LABELS.panTouch}</li>
      </ul>
    </section>
  )
}
