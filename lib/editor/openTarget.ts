import type { fabric } from 'fabric'
import { FRAME_RENAME_EVENT } from '../canvas/events'
import { isOverObject, objectAt } from '../canvas/hitTest'
import { toScreen } from '../canvas/viewport'
import { isInstance } from '../components/nodePaths'
import { isFrame } from '../frames/frames'
import { isOnTitle } from '../frames/frameTitle'
import { isLinearObject, type Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'
import { createTextAt } from '../text/createText'
import { isTextEditable, startTextEditing } from '../text/inlineEditor'
import { findWritingPlace, isHollow, isInsideHollow, startWritingIn } from './writingPlace'

// 部品の中から、文字を書き換えられる要素を探す（point の下にあるものを優先する）
const findTextIn = (
  canvas: fabric.Canvas,
  group: fabric.Group,
  point: Point2D
): fabric.Object | null => {
  const found: fabric.Object[] = []
  const visit = (obj: fabric.Object): void => {
    if (obj.type === 'group') (obj as fabric.Group).getObjects().forEach(visit)
    else if (obj.visible !== false && isTextEditable(obj)) found.unshift(obj)
  }
  visit(group)
  const isUnder = (obj: fabric.Object) => isOverObject(canvas, obj, point)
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
  // 表は、押したセルの文字をすぐに直せるようにする
  if (child && group.data?.isTable) startTextEditing(canvas, child)
  canvas.requestRenderAll()
}

// 何もない場所に、その場で文字を書き始める
export const writeTextAt = (canvas: fabric.Canvas, point: Point2D): void => {
  const text = createTextAt(point)
  useCanvasStore.getState().insertObjects([text], { record: false })
  startTextEditing(canvas, text)
}

// 要素の中を開く。グループなら中へ入り、文字を持てるものなら書き始める
export const openTarget = (canvas: fabric.Canvas, target: fabric.Object, point: Point2D): void => {
  if (isInstance(target)) {
    const node = findTextIn(canvas, target, point)
    if (node) startTextEditing(canvas, node, { instance: target })
  } else if (target.type === 'group') enterGroupAt(canvas, target, point)
  else startTextEditing(canvas, target)
}

// ダブルクリックやダブルタップで押した所を開く。フレームの見出しでは名前を変え、
// 何もない所（フレームと、塗りの無い図形の内側を含む）では、そこを囲む図形の文字か、新しい文字を書き始める
export const openAt = (
  canvas: fabric.Canvas,
  target: fabric.Object | null | undefined,
  point: Point2D
): void => {
  if (isFrame(target) && isOnTitle(canvas, target, toScreen(canvas, point))) {
    canvas.fire(FRAME_RENAME_EVENT, { target })
    return
  }
  const place = findWritingPlace(canvas, point)
  if (!target || isFrame(target) || isInsideHollow(canvas, target, point)) {
    if (!place || !startWritingIn(canvas, place)) writeTextAt(canvas, point)
    return
  }
  // 塗りの無い図形の下にあるものを押したことになっていても、見えている手前の図形に書く
  const isBehind = !isHollow(target) && !isLinearObject(target)
  if (isBehind && place && isHollow(place.node) && !place.node.group) startWritingIn(canvas, place)
  else openTarget(canvas, target, point)
}
