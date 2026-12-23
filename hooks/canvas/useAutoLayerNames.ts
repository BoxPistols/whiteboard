import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { refreshAutoName } from '@/lib/editor/layerNames'
import { useCanvasStore } from '@/lib/store'

// 書いた文字を、レイヤーの名前にも使う（利用者が名前を付けたレイヤーは変えない）
export const useAutoLayerNames = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleChange = ({ target }: CanvasEvent) => {
      if (!target || target.excludeFromExport || target.type === 'activeSelection') return
      const { layers, setLayers } = useCanvasStore.getState()
      const next = refreshAutoName(target, layers)
      if (next !== layers) setLayers(next)
    }
    return listen(canvas, {
      'object:modified': handleChange,
      'text:editing:exited': handleChange,
    })
  }, [canvas])
}
