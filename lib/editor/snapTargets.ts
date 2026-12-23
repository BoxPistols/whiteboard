import type { fabric } from 'fabric'
import { getVisibleBox } from '../canvas/viewport'
import { boxesOverlap, getSceneBox, type SceneBox } from '../geometry/absolute'
import { isLinearObject } from '../geometry/linear'
import { isInOpenGroup } from '../groups/groupEditing'

// 位置をそろえる相手の範囲を返す関数を作る。skip には、一緒に動く要素を渡す。
// 引いている途中に画面が動いたら、見えるようになった要素にもそろえる
export const createSnapTargets = (
  canvas: fabric.Canvas,
  skip: fabric.Object[] = []
): (() => SceneBox[]) => {
  const skipped = new Set(skip)
  const candidates = canvas
    .getObjects()
    .filter(
      (obj) =>
        !skipped.has(obj) &&
        obj.visible !== false &&
        !obj.excludeFromExport &&
        !isLinearObject(obj) &&
        isInOpenGroup(canvas, obj)
    )
    .map(getSceneBox)
  let view = ''
  let visible: SceneBox[] = []
  return () => {
    const current = canvas.viewportTransform?.join() ?? ''
    if (current !== view) {
      view = current
      const area = getVisibleBox(canvas)
      visible = candidates.filter((box) => boxesOverlap(box, area))
    }
    return visible
  }
}
