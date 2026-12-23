import type { fabric } from 'fabric'
import { frameAt } from '../frames/frames'
import { boxCenter, boxContainsBox, getSceneBox, type SceneBox } from '../geometry/absolute'
import { isInOpenGroup } from '../groups/groupEditing'

// 囲んだ要素より、これだけは大きいこと（ボード上の px）。同じ大きさで重ねて描いた図形まで
// 奥に入れると、描いたものがすっかり隠れて見えない
const MIN_ROOM = 2

const isAround = (outer: SceneBox, inner: SceneBox): boolean =>
  boxContainsBox(outer, inner) &&
  Math.max(outer.width - inner.width, outer.height - inner.height) >= MIN_ROOM

// 囲んでいる要素のうち、いちばん奥のもの。box の中心が載っているフレームより奥の要素は、
// フレームに隠れて見えていないため数えない
const findBackmostEnclosed = (
  canvas: fabric.Canvas,
  drawn: fabric.Object,
  box: SceneBox
): fabric.Object | undefined => {
  const objects = canvas.getObjects()
  const isEnclosed = (obj: fabric.Object) => isAround(box, getSceneBox(obj))
  const base = frameAt(canvas, boxCenter(box), (frame) => frame !== drawn && !isEnclosed(frame))
  return objects
    .slice(base ? objects.indexOf(base) + 1 : 0)
    .find(
      (obj) =>
        obj !== drawn &&
        obj.visible !== false &&
        !obj.excludeFromExport &&
        isInOpenGroup(canvas, obj) &&
        isEnclosed(obj)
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
