import type { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'

// 指で長押しした要素と、触れる前に選んでいた要素
export interface LongPress {
  target: fabric.Object
  selected: fabric.Object[]
}

const selections = new WeakMap<Event, fabric.Object[]>()

// 長押しを、右クリックと同じ「メニューを開く」イベントとして送る。
// 触れた時点で選択は入れ替わるため、その前に選んでいた要素を添える
export const sendLongPress = (
  element: HTMLElement,
  { x, y }: Point2D,
  selected: fabric.Object[]
): void => {
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
  })
  selections.set(event, selected)
  element.dispatchEvent(event)
}

// メニューを開いたのが長押しなら、押した要素と、触れる前の選択を返す
export const readLongPress = (canvas: fabric.Canvas, e: MouseEvent): LongPress | null => {
  const selected = selections.get(e)
  const target = selected && (canvas.findTarget(e, true) as fabric.Object | undefined)
  return selected && target ? { target, selected } : null
}
