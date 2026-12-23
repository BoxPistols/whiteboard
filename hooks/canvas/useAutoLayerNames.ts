import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { refreshLayer } from '@/lib/editor/layerNames'
import { selectedObjectsOf } from '@/lib/editor/objectProps'
import { useCanvasStore } from '@/lib/store'

// 書いた文字をレイヤーの名前にも使い、一覧の絵を要素の種類に合わせる
// （利用者が付けた名前は変えない）
export const useAutoLayerNames = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const handleChange = ({ target }: CanvasEvent) => {
      if (!target || target.excludeFromExport) return
      const { layers, setLayers } = useCanvasStore.getState()
      const next = selectedObjectsOf(target).reduce((all, obj) => refreshLayer(obj, all), layers)
      if (next !== layers) setLayers(next)
    }
    return listen(canvas, {
      'object:modified': handleChange,
      'text:editing:exited': handleChange,
    })
  }, [canvas])
}
