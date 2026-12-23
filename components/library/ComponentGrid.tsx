'use client'

import { useRef } from 'react'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import ComponentCard from './ComponentCard'
import ComponentDragGhost from './ComponentDragGhost'
import { useComponentDrag } from './useComponentDrag'

interface ComponentGridProps {
  components: ComponentDefinition[]
}

// 部品のカードを並べる。カードをつかんで、ボードの好きな所に置ける
export default function ComponentGrid({ components }: ComponentGridProps) {
  const listRef = useRef<HTMLUListElement>(null)
  const drag = useComponentDrag(listRef)
  const dragged = components.find((c) => c.id === drag?.item)
  return (
    <>
      <ul
        ref={listRef}
        className="grid min-h-0 flex-1 touch-pan-y auto-rows-min grid-cols-[repeat(auto-fill,minmax(min(calc(50%-6px),112px),1fr))] gap-x-3 gap-y-2 overflow-y-auto px-3 pb-3 pt-1"
      >
        {components.map((c) => (
          <ComponentCard key={c.id} component={c} />
        ))}
      </ul>
      {drag && dragged && <ComponentDragGhost drag={drag} component={dragged} />}
    </>
  )
}
