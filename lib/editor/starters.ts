import type { fabric } from 'fabric'
import { getViewCenter } from '../canvas/viewport'
import { useCanvasStore } from '../store'
import { startTextEditing } from '../text/inlineEditor'
import { getDrawStyle } from './drawing'
import { writeTextAt } from './openTarget'
import { boxFromClick, createBoxShape, createLinear } from './shapeFactory'

export type StarterTool = 'sticky' | 'rectangle' | 'arrow' | 'text'

const ARROW_LENGTH = 160

// 何もないボードの中央に、最初の要素を置く。文字を書けるものは、そのまま書き始められる
export const insertStarter = (canvas: fabric.Canvas, tool: StarterTool): void => {
  const center = getViewCenter(canvas)
  if (tool === 'text') {
    writeTextAt(canvas, center)
    return
  }
  const obj =
    tool === 'arrow'
      ? createLinear(
          tool,
          { x: center.x - ARROW_LENGTH / 2, y: center.y },
          { x: center.x + ARROW_LENGTH / 2, y: center.y },
          getDrawStyle()
        )
      : createBoxShape(tool, boxFromClick(tool, center), getDrawStyle())
  useCanvasStore.getState().insertObjects([obj])
  if (tool === 'sticky') startTextEditing(canvas, obj)
}
