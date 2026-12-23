import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent } from '@testing-library/react'
import { DRAG_GRIP_ATTRIBUTE, listenDrag } from '../dom/dragGesture'

const START = { clientX: 50, clientY: 50 }
const onLift = vi.fn()
const onDrag = vi.fn()
const onDrop = vi.fn()
const onEnd = vi.fn()

let list: HTMLElement
let item: HTMLElement
let grip: HTMLElement
let unlisten: () => void

const press = (target: Element, pointerType: 'mouse' | 'touch' | 'pen', init: object = {}) =>
  fireEvent.pointerDown(target, { ...START, pointerType, pointerId: 1, isPrimary: true, ...init })
const move = (dx: number, dy: number, init: object = {}) =>
  fireEvent.pointerMove(window, {
    clientX: START.clientX + dx,
    clientY: START.clientY + dy,
    pointerId: 1,
    buttons: 1,
    ...init,
  })
const release = () => fireEvent.pointerUp(window, { pointerId: 1 })
// 止められなかったときに true
const touchEnd = () => fireEvent.touchEnd(item)
const setScrollable = (scrollHeight: number) => {
  list.style.overflowY = 'auto'
  Object.defineProperty(list, 'scrollHeight', { value: scrollHeight, configurable: true })
  Object.defineProperty(list, 'clientHeight', { value: 100, configurable: true })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  list = document.body.appendChild(document.createElement('ul'))
  item = list.appendChild(document.createElement('li'))
  item.id = 'item'
  grip = item.appendChild(document.createElement('span'))
  grip.setAttribute(DRAG_GRIP_ATTRIBUTE, '')
  unlisten = listenDrag<string>(list, () => ({
    pick: (target) => target.closest('li')?.id ?? null,
    onLift,
    onDrag,
    onDrop,
    onEnd,
  }))
})
afterEach(() => {
  unlisten()
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('マウスでつかむ', () => {
  it('手の揺れを超えて動かすとつかみ、離した所に落とす', () => {
    press(item, 'mouse')
    move(2, 1)
    expect(onLift).not.toHaveBeenCalled()
    move(0, 30)
    expect(onLift).toHaveBeenCalledWith('item', { x: 50, y: 80 }, false)
    vi.advanceTimersToNextFrame()
    expect(onDrag).toHaveBeenLastCalledWith('item', { x: 50, y: 80 })
    move(0, 60)
    release()
    expect(onDrop).toHaveBeenCalledWith('item', { x: 50, y: 110 })
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('動かして離したときの click だけを、押したことにしない', () => {
    const handleClick = vi.fn()
    item.addEventListener('click', handleClick)
    press(item, 'mouse')
    move(0, 30)
    release()
    fireEvent.click(item)
    expect(handleClick).not.toHaveBeenCalled()
    vi.runAllTimers()
    fireEvent.click(item)
    press(item, 'mouse')
    release()
    fireEvent.click(item)
    expect(handleClick).toHaveBeenCalledTimes(2)
  })

  it('つかめない所や、ほかのボタンでは始めない', () => {
    press(list, 'mouse')
    move(0, 30)
    press(item, 'mouse', { button: 2 })
    move(0, 30)
    expect(onLift).not.toHaveBeenCalled()
  })

  it('画面の外でボタンを離していたら、やめる', () => {
    press(item, 'mouse')
    move(0, 30)
    move(0, 60, { buttons: 0 })
    release()
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onDrop).not.toHaveBeenCalled()
  })
})

describe('指でつかむ', () => {
  it('つまみなら、すぐにつかむ', () => {
    press(grip, 'touch')
    move(0, 5)
    expect(onLift).toHaveBeenCalledWith('item', { x: 50, y: 55 }, true)
  })

  it('ほかの所は、少し押し続けるとつかむ。その後の動きは、一覧を送るのに使わせない', () => {
    setScrollable(500)
    press(item, 'touch')
    expect(fireEvent.touchMove(item)).toBe(true)
    vi.advanceTimersByTime(300)
    expect(onLift).toHaveBeenCalledTimes(1)
    expect(fireEvent.touchMove(item)).toBe(false)
    move(0, 40)
    release()
    expect(touchEnd()).toBe(false)
    expect(onDrop).toHaveBeenCalledWith('item', { x: 50, y: 90 })
  })

  it('すぐに縦へ引いたときは、一覧を送る動きに任せる', () => {
    setScrollable(500)
    press(item, 'touch')
    move(2, 12)
    vi.advanceTimersByTime(1000)
    move(2, 60)
    release()
    expect(onLift).not.toHaveBeenCalled()
  })

  it.each([
    ['一覧を送れない向き', 500, [14, 3]],
    ['全部見えている一覧', 100, [2, 14]],
  ])('%sなら、すぐに引いてもつかむ', (_, scrollHeight, [dx, dy]) => {
    setScrollable(scrollHeight)
    press(item, 'touch')
    move(dx, dy)
    expect(onLift).toHaveBeenCalledTimes(1)
  })

  it('動かさずに長く押して離すと、メニューを開く。メニューの無い所では、押したことにする', () => {
    const openMenu = vi.fn((e: Event) => e.preventDefault())
    item.addEventListener('contextmenu', openMenu)
    press(item, 'touch')
    vi.advanceTimersByTime(600)
    // 押している間に端末が出すメニューは、受け取らない
    expect(fireEvent.contextMenu(item)).toBe(false)
    expect(openMenu).not.toHaveBeenCalled()
    release()
    expect(openMenu).toHaveBeenCalledTimes(1)
    expect(touchEnd()).toBe(false)
    expect(onDrop).not.toHaveBeenCalled()

    item.removeEventListener('contextmenu', openMenu)
    press(item, 'touch')
    vi.advanceTimersByTime(600)
    release()
    expect(touchEnd()).toBe(true)
  })
})

describe('途中でやめる', () => {
  it.each([
    ['Esc', () => void fireEvent.keyDown(document.body, { key: 'Escape' })],
    [
      '2本目の指',
      () =>
        void fireEvent.pointerDown(document.body, {
          pointerType: 'touch',
          pointerId: 2,
          isPrimary: false,
        }),
    ],
    ['端末による打ち切り', () => void fireEvent.pointerCancel(window, { pointerId: 1 })],
  ])('%sで元に戻し、離しても落とさない', (_, cancel) => {
    press(grip, 'touch')
    move(0, 40)
    cancel()
    expect(onEnd).toHaveBeenCalledTimes(1)
    move(0, 80)
    release()
    expect(onDrop).not.toHaveBeenCalled()
    vi.advanceTimersToNextFrame()
    expect(onDrag).not.toHaveBeenCalled()
  })

  it('つかんでいる間の Esc は、ほかへ届けない。つかんでいなければ届く', () => {
    const handleKey = vi.fn()
    document.body.addEventListener('keydown', handleKey)
    press(item, 'mouse')
    move(0, 40)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(handleKey).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(handleKey).toHaveBeenCalledTimes(1)
    document.body.removeEventListener('keydown', handleKey)
  })
})
