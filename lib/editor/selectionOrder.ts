import type { fabric } from 'fabric'
import { getSceneCenter } from '../geometry/absolute'

// 何番目に選ばれたか。一度に選ばれたものどうしは、同じ番号になる
const ranks = new WeakMap<fabric.Canvas, Map<fabric.Object, number>>()

// 選んでいるものが変わるたびに呼ぶ。選び続けているものの番号は変えない
export const updateSelectionOrder = (canvas: fabric.Canvas): void => {
  const previous = ranks.get(canvas) ?? new Map<fabric.Object, number>()
  const next = Math.max(0, ...previous.values()) + 1
  ranks.set(canvas, new Map(canvas.getActiveObjects().map((o) => [o, previous.get(o) ?? next])))
}

// すべて選ぶときなど、前に選んでいたものを「先に選んだもの」と数えないときに、選び直す前に呼ぶ
export const forgetSelectionOrder = (canvas: fabric.Canvas): void => {
  ranks.delete(canvas)
}

// 選んだ順を、並んでいるとおりに決め直す。順は、続けて同じものを選び直しても残る
export const setSelectionOrder = (canvas: fabric.Canvas, objects: fabric.Object[]): void => {
  ranks.set(canvas, new Map(objects.map((o, i) => [o, i + 1])))
}

// 2つを、先に選んだ順に並べる。囲んでまとめて選んだときは、左から右、上から下の順にする
export const sortBySelectionOrder = (
  canvas: fabric.Canvas,
  [a, b]: [fabric.Object, fabric.Object]
): [fabric.Object, fabric.Object] => {
  const order = ranks.get(canvas)
  const [p, q] = [getSceneCenter(a), getSceneCenter(b)]
  const [dx, dy] = [p.x - q.x, p.y - q.y]
  const byPosition = Math.abs(dx) >= Math.abs(dy) ? dx : dy
  const difference = (order?.get(a) ?? 0) - (order?.get(b) ?? 0) || byPosition
  return difference > 0 ? [b, a] : [a, b]
}
