import { act, fireEvent } from '@testing-library/react'
import type { Point } from './pointer'

const nextFrame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => done())))

// 一覧の中のものを、つかんで運ぶ。押したことは target に、続きは画面全体に届く
export const createDrag = (pointerType: 'mouse' | 'touch' = 'mouse') => {
  const at = ({ x, y }: Point): PointerEventInit => ({
    pointerType,
    isPrimary: true,
    pointerId: 1,
    buttons: 1,
    clientX: x,
    clientY: y,
  })
  const press = (target: Element, point: Point) => fireEvent.pointerDown(target, at(point))
  // 落ちる所は、次に描くときに決まる
  const move = async (point: Point) => {
    fireEvent.pointerMove(window, at(point))
    await nextFrame()
  }
  const release = () => fireEvent.pointerUp(window, { pointerId: 1 })
  return {
    press,
    move,
    release,
    drag: async (target: Element, from: Point, to: Point) => {
      press(target, from)
      await move(to)
      release()
    },
  }
}
