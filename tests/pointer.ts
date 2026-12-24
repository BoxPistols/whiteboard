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
  const move = (at: Point, init?: MouseEventInit) => {
    send(window, 'pointermove', at, init)
    send(document, 'mousemove', at, init)
  }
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

// ボードに1本の指で触れる。指の位置は、つかんだ要素やつまみの判定も含めて fabric に任せる
export const createFinger = (canvas: fabric.Canvas) => {
  let last: Point = { x: 0, y: 0 }
  const send = (type: string, at: Point) => {
    last = at
    const touch = { identifier: 1, clientX: at.x, clientY: at.y, pageX: at.x, pageY: at.y }
    const isEnd = type === 'touchend' || type === 'touchcancel'
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.assign(event, { touches: isEnd ? [] : [touch], changedTouches: [touch] })
    canvas.getSelectionElement().dispatchEvent(event)
  }
  // 2本の指で触れる（続けて呼ぶと、その位置まで動かす）
  let isPinching = false
  const pinch = (...points: [Point, Point]) => {
    const touches = points.map((at, i) => ({ identifier: i + 1, clientX: at.x, clientY: at.y }))
    const type = isPinching ? 'touchmove' : 'touchstart'
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.assign(event, { touches, changedTouches: touches })
    isPinching = true
    canvas.getSelectionElement().dispatchEvent(event)
  }
  return {
    pinch,
    start: (at: Point) => send('touchstart', at),
    move: (at: Point) => send('touchmove', at),
    end: () => send('touchend', last),
    cancel: () => send('touchcancel', last),
  }
}
