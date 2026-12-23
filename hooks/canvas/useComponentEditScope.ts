import { useEffect } from 'react'
import type { fabric } from 'fabric'
import type { ComponentEditSession } from '@/lib/components/componentTypes'
import { setOutsideIds } from '@/lib/groups/groupEditing'
import { useCanvasStore } from '@/lib/store'

// 部品の中身を編集している間は、その部品だけを操作の対象にする
export const useComponentEditScope = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const apply = (session: ComponentEditSession | null) => {
      setOutsideIds(canvas, session?.baselineIds ?? null)
      canvas.requestRenderAll()
    }
    apply(useCanvasStore.getState().componentEdit)
    const unsubscribe = useCanvasStore.subscribe(({ componentEdit }, previous) => {
      if (componentEdit !== previous.componentEdit) apply(componentEdit)
    })
    return () => {
      unsubscribe()
      setOutsideIds(canvas, null)
    }
  }, [canvas])
}
