import { useEffect, useState, type RefObject } from 'react'
import { fabric } from 'fabric'
import { CANVAS_CLOSE_EVENT, listen } from '@/lib/canvas/events'
import { installTransformStep } from '@/lib/canvas/transformStep'
import { installInteractionPolicy } from '@/lib/canvas/interaction'
import { installMosaicRendering } from '@/lib/canvas/mosaic'
import { installRenderHooks } from '@/lib/canvas/renderHooks'
import { installFractionDigits } from '@/lib/canvas/serialize'
import { panBy } from '@/lib/canvas/viewport'
import { applyObjectBehavior, applySelectionStyle } from '@/lib/editor/objectBehavior'
import { MARQUEE_FILL, SELECTION_COLOR } from '@/lib/editor/uiColors'
import { installLabelRendering } from '@/lib/label/labelRender'
import { installSmartWrap } from '@/lib/label/smartWrap'
import { useCanvasStore } from '@/lib/store'
import { installEditingKeys } from '@/lib/text/editingKeys'

// fabric の標準の動きへの追加。キャンバスを作る前に一度だけ行う
applySelectionStyle()
installLabelRendering()
installSmartWrap()
installEditingKeys()
installRenderHooks()
installMosaicRendering()
installInteractionPolicy()
installFractionDigits()
installTransformStep()

const CANVAS_OPTIONS: fabric.ICanvasOptions = {
  enableRetinaScaling: true,
  preserveObjectStacking: true,
  uniformScaling: false,
  selectionColor: MARQUEE_FILL,
  selectionBorderColor: SELECTION_COLOR,
  selectionLineWidth: 1,
}

// 描画用のキャンバスを作り、置かれている枠の大きさに合わせ続ける
export const useFabricCanvas = (ref: RefObject<HTMLCanvasElement | null>): fabric.Canvas | null => {
  const [canvas, setCanvas] = useState<fabric.Canvas | null>(null)

  useEffect(() => {
    const element = ref.current
    const container = element?.parentElement
    if (!element || !container) return
    const next = new fabric.Canvas(element, {
      ...CANVAS_OPTIONS,
      width: container.clientWidth,
      height: container.clientHeight,
      // Shift を押しながら辺のつまみを動かしても、斜めにゆがまないようにする
      altActionKey: 'none',
      // 縦横比を保つか自由に変えるかは、要素ごとに決める（useSmartResize）
      uniScaleKey: 'none',
    } as fabric.ICanvasOptions)
    const unlisten = listen(next, {
      'object:added': ({ target }) => {
        if (target) applyObjectBehavior(target)
      },
    })
    let origin = container.getBoundingClientRect()
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const rect = container.getBoundingClientRect()
      next.setDimensions({ width, height })
      // 左のパネルを開閉しても、描いたものが画面の上で動かないようにする
      panBy(next, origin.left - rect.left, origin.top - rect.top)
      origin = rect
      next.renderAll()
    })
    observer.observe(container)
    useCanvasStore.getState().setFabricCanvas(next)
    setCanvas(next)
    return () => {
      next.fire(CANVAS_CLOSE_EVENT)
      observer.disconnect()
      unlisten()
      setCanvas(null)
      useCanvasStore.getState().setFabricCanvas(null)
      next.dispose()
      // この後に動くほかのフックの片付けから描画を頼まれても、描く先が無い
      next.requestRenderAll = () => next
    }
  }, [ref])

  return canvas
}
