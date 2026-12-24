import type { fabric } from 'fabric'
import { isOpaque, visibleChildrenOf } from '../canvas/visibleLines'
import { getOutline, isInsideOutline } from '../connectors/connectorGeometry'
import { frameAt } from '../frames/frames'
import {
  boxCenter,
  boxContainsBox,
  cornersOfBox,
  getSceneBox,
  type SceneBox,
} from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { isInOpenGroup } from '../groups/groupEditing'

// 囲んだ要素より、これだけは大きいこと（ボード上の px）。同じ大きさで重ねて描いた図形まで
// 奥に入れると、描いたものがすっかり隠れて見えない
const MIN_ROOM = 2

const isAround = (outer: SceneBox, inner: SceneBox): boolean =>
  boxContainsBox(outer, inner) &&
  Math.max(outer.width - inner.width, outer.height - inner.height) >= MIN_ROOM

// 手前にある cover の、透けて見えない面が、点をすべて覆っているか。
// グループや部品では、中のどれか1つで覆っていればよい（切り抜いたものは、見えている形が分からないため数えない）
const isCovering = (cover: fabric.Object, points: Point2D[]): boolean => {
  if (cover.type === 'group') {
    const isWhole = (cover.opacity ?? 1) === 1 && !cover.clipPath
    return isWhole && visibleChildrenOf(cover).some((child) => isCovering(child, points))
  }
  if (!isOpaque(cover)) return false
  const outline = getOutline(cover)
  return points.every((point) => isInsideOutline(outline, point))
}

// 写真やカードなど、手前にある cover に隠れて、まったく見えていないか
const isHiddenBy = (cover: fabric.Object, obj: fabric.Object): boolean =>
  cover.visible !== false &&
  !cover.excludeFromExport &&
  isCovering(cover, cornersOfBox(getSceneBox(obj)))

// 囲んでいる要素のうち、いちばん奥のもの。box の中心が載っているフレームより奥の要素は、
// フレームに隠れて見えていないため数えない。写真やカードの下に隠れているものも同じ
const findBackmostEnclosed = (
  canvas: fabric.Canvas,
  drawn: fabric.Object,
  box: SceneBox
): fabric.Object | undefined => {
  const objects = canvas.getObjects()
  const isEnclosed = (obj: fabric.Object) => isAround(box, getSceneBox(obj))
  const base = frameAt(canvas, boxCenter(box), (frame) => frame !== drawn && !isEnclosed(frame))
  const shown = objects.slice(base ? objects.indexOf(base) + 1 : 0)
  return shown.find(
    (obj, i) =>
      obj !== drawn &&
      obj.visible !== false &&
      !obj.excludeFromExport &&
      isInOpenGroup(canvas, obj) &&
      isEnclosed(obj) &&
      !shown.slice(i + 1).some((o) => o !== drawn && !isEnclosed(o) && isHiddenBy(o, obj))
  )
}

// 囲むように描いている図形は、囲んだ要素を隠さないよう、そのすぐ後ろに置く。囲んでいなければ、いちばん手前
export const placeBehindEnclosed = (
  canvas: fabric.Canvas,
  drawn: fabric.Object,
  box: SceneBox
): void => {
  const enclosed = findBackmostEnclosed(canvas, drawn, box)
  const others = canvas.getObjects().filter((obj) => obj !== drawn)
  const index = enclosed ? others.indexOf(enclosed) : others.length
  if (canvas.getObjects().indexOf(drawn) !== index) canvas.moveTo(drawn, index)
}
