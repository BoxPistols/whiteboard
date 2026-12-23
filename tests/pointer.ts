import type { fabric } from 'fabric'

export interface Point {
  x: number
  y: number
}

// 選択枠のつまみの、画面での位置
export const handleOf = (obj: fabric.Object, key: string): Point => {
  obj.setCoords()
  const { x, y } = (obj.oCoords as unknown as Record<string, Point>)[key]
  return { x, y }
}

// ボードの上でマウスを動かす。どの要素やつまみに当たるかの判定は、fabric に任せる
export const createPointer = (canvas: fabric.Canvas) => {
  let last: Point = { x: 0, y: 0 }
  const send = (target: EventTarget, type: string, at: Point, init: MouseEventInit = {}) => {
    last = at
    target.dispatchEvent(
      new MouseEvent(type, {
        clientX: at.x,
        clientY: at.y,
        bubbles: true,
        cancelable: true,
        ...init,
      })
    )
  }
  const down = (at: Point, init?: MouseEventInit) => {
    const element = canvas.getSelectionElement()
    send(window, 'pointerdown', at, init)
    send(element, 'mousedown', at, init)
  }
  const move = (at: Point, init?: MouseEventInit) => send(document, 'mousemove', at, init)
  const up = (init?: MouseEventInit) => {
    send(window, 'pointerup', last, init)
    send(document, 'mouseup', last, init)
  }
  return {
    down,
    move,
    up,
    click: (at: Point, init?: MouseEventInit) => {
      down(at, init)
      up(init)
    },
    drag: (from: Point, to: Point, init?: MouseEventInit) => {
      down(from, init)
      move({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, init)
      move(to, init)
      up(init)
    },
  }
}
