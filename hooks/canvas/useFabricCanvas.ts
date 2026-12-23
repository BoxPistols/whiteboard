import { useEffect, useState, type RefObject } from 'react'
import { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { installInteractionPolicy } from '@/lib/canvas/interaction'
import { installFading } from '@/lib/canvas/renderHooks'
import {
  applyObjectBehavior,
  applySelectionStyle,
  LINE_HIT_TOLERANCE,
} from '@/lib/editor/objectBehavior'
import { MARQUEE_FILL, SELECTION_COLOR } from '@/lib/editor/uiColors'
import { installLabelRendering } from '@/lib/label/shapeLabel'
import { installSmartWrap } from '@/lib/label/smartWrap'
import { useCanvasStore } from '@/lib/store'

// fabric の標準の動きへの追加。キャンバスを作る前に一度だけ行う
applySelectionStyle()
installLabelRendering()
installSmartWrap()
installFading()
installInteractionPolicy()

const CANVAS_OPTIONS: fabric.ICanvasOptions = {
  enableRetinaScaling: true,
  preserveObjectStacking: true,
  uniformScaling: false,
  targetFindTolerance: LINE_HIT_TOLERANCE,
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
    } as fabric.ICanvasOptions)
    const unlisten = listen(next, {
      'object:added': ({ target }) => {
        if (target) applyObjectBehavior(target)
      },
    })
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      next.setDimensions({ width, height })
      next.renderAll()
    })
    observer.observe(container)
    useCanvasStore.getState().setFabricCanvas(next)
    setCanvas(next)
    return () => {
      observer.disconnect()
      unlisten()
      setCanvas(null)
      useCanvasStore.getState().setFabricCanvas(null)
      next.dispose()
    }
  }, [ref])

  return canvas
}
