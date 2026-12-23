import type { RefObject } from 'react'
import { usePointerDrag, type PointerDrag } from '@/hooks/usePointerDrag'
import { scenePointAt } from '@/lib/canvas/viewport'
import { useCanvasStore } from '@/lib/store'
import { canPlace } from './componentMenu'

// カードの、つかめる所に付ける。値は部品の id
export const COMPONENT_CARD_ATTRIBUTE = 'data-component-card'

// 部品のカードをつかんで、ボードの上で離した所に置く。返す値の item は部品の id
export const useComponentDrag = (
  listRef: RefObject<HTMLElement | null>
): PointerDrag<string> | null =>
  usePointerDrag<string>(listRef, {
    pick: (target) => {
      const id = target
        .closest(`[${COMPONENT_CARD_ATTRIBUTE}]`)
        ?.getAttribute(COMPONENT_CARD_ATTRIBUTE)
      return id && canPlace(useCanvasStore.getState(), id) ? id : null
    },
    onDrop: (id, at) => {
      const { fabricCanvas: canvas, insertInstance } = useCanvasStore.getState()
      const point = canvas && scenePointAt(canvas, at)
      if (point) void insertInstance(id, point)
    },
  })
