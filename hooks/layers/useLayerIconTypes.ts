import { useMemo } from 'react'
import { isMosaic } from '@/lib/canvas/mosaic'
import { walkObjects } from '@/lib/geometry/resize'
import { useCanvasStore } from '@/lib/store'
import type { NodeType } from '@/types'

export type LayerIconType = NodeType | 'IMAGE' | 'TRIANGLE' | 'MOSAIC'

// 要素を調べないと、見分けられないものを含む種類
const SHARED_TYPES = new Set<NodeType>(['VECTOR', 'POLYGON', 'RECTANGLE'])

// レイヤーの種類（type）だけでは、画像はペンと、三角形はひし形と、モザイクは四角と見分けられないため、
// ボードの要素から調べる。要素のID と、アイコンの種類の対応を返す
export const useLayerIconTypes = (): Map<string, LayerIconType> => {
  const canvas = useCanvasStore((s) => s.fabricCanvas)
  const layers = useCanvasStore((s) => s.layers)
  // ページを開いた直後は、一覧が先にそろい、ボードの要素は後から届く
  const isLoaded = useCanvasStore((s) => s.loadedPageId === s.currentPageId)

  return useMemo(() => {
    const types = new Map<string, LayerIconType>()
    if (!isLoaded || !layers.some(({ type }) => SHARED_TYPES.has(type))) return types
    canvas?.getObjects().forEach((root) =>
      walkObjects(root, (obj) => {
        const id = obj.data?.id
        if (id && obj.type === 'image') types.set(id, 'IMAGE')
        else if (id && obj.data?.type === 'triangle') types.set(id, 'TRIANGLE')
        else if (id && isMosaic(obj)) types.set(id, 'MOSAIC')
      })
    )
    return types
  }, [canvas, layers, isLoaded])
}
