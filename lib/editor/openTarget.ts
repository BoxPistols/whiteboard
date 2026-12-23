import type { fabric } from 'fabric'
import { FRAME_RENAME_EVENT } from '../canvas/events'
import { objectAt } from '../canvas/hitTest'
import { toScreen } from '../canvas/viewport'
import { isInstance } from '../components/nodePaths'
import { getOutline, isInsideOutline } from '../connectors/connectorGeometry'
import { isFrame } from '../frames/frames'
import { isOnTitle } from '../frames/frameTitle'
import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'
import { createTextAt } from '../text/createText'
import { isTextEditable, startTextEditing } from '../text/inlineEditor'

// 部品の中から、文字を書き換えられる要素を探す（point の下にあるものを優先する）
const findTextIn = (group: fabric.Group, point: Point2D): fabric.Object | null => {
  const found: fabric.Object[] = []
  const visit = (obj: fabric.Object): void => {
    if (obj.type === 'group') (obj as fabric.Group).getObjects().forEach(visit)
    else if (obj.visible !== false && isTextEditable(obj)) found.unshift(obj)
  }
  visit(group)
  const isUnder = (obj: fabric.Object) => isInsideOutline(getOutline(obj), point)
  // 文字を持つものを、文字の無い背景の図形より優先する
  const hasText = (obj: fabric.Object) =>
    !!(obj as fabric.IText).text || !!obj.data?.label?.text || obj.type === 'textbox'
  const written = found.filter(hasText)
  return written.find(isUnder) ?? (written.length > 0 ? written[0] : (found.find(isUnder) ?? null))
}

const enterGroupAt = (canvas: fabric.Canvas, group: fabric.Object, point: Point2D): void => {
  const children = new Set(useCanvasStore.getState().enterGroup(group))
  const child = objectAt(canvas, point, (obj) => children.has(obj) && !!obj.selectable)
  if (child) canvas.setActiveObject(child)
  canvas.requestRenderAll()
}

// 何もない場所に、その場で文字を書き始める
export const writeTextAt = (canvas: fabric.Canvas, point: Point2D): void => {
  const text = createTextAt(point)
  useCanvasStore.getState().insertObjects([text], { record: false })
  startTextEditing(canvas, text)
}

// 要素の中を開く。グループなら中へ入り、文字を持てるものなら書き始める。
// フレームの見出しでは名前を変え、何もない場所（フレームの内側を含む）では、新しい文字を書き始める
export const openTarget = (
  canvas: fabric.Canvas,
  target: fabric.Object | null | undefined,
  point: Point2D
): void => {
  if (target && isFrame(target) && isOnTitle(canvas, target, toScreen(canvas, point))) {
    canvas.fire(FRAME_RENAME_EVENT, { target })
  } else if (!target || isFrame(target)) writeTextAt(canvas, point)
  else if (isInstance(target)) {
    const node = findTextIn(target, point)
    if (node) startTextEditing(canvas, node, { instance: target })
  } else if (target.type === 'group') enterGroupAt(canvas, target, point)
  else startTextEditing(canvas, target)
}
