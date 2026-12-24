import { renderHook } from '@testing-library/react'
import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStrayPress } from '@/hooks/canvas/useStrayPress'
import { internalsOf } from '@/lib/canvas/internals'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'

interface PressOptions {
  at?: { x: number; y: number }
  time: number
}

const handleBoard = vi.fn()
const handleCard = vi.fn()
let board: HTMLElement
let button: HTMLElement
let card: HTMLElement
let menu: HTMLElement

const press = (target: Element, { at = { x: 100, y: 100 }, time }: PressOptions) => {
  const init = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, detail: 1 }
  const down = new PointerEvent('pointerdown', init)
  Object.defineProperty(down, 'timeStamp', { value: time })
  target.dispatchEvent(down)
  target.dispatchEvent(new MouseEvent('mousedown', init))
  target.dispatchEvent(new MouseEvent('click', init))
}

beforeEach(() => {
  const canvas = new fabric.Canvas(null)
  const { wrapperEl, upperCanvasEl } = internalsOf(canvas)
  board = upperCanvasEl
  button = document.createElement('button')
  card = document.createElement('button')
  menu = document.createElement('div')
  menu.setAttribute(FLOATING_ATTRIBUTE, '')
  menu.append(document.createElement('button'))
  document.body.append(wrapperEl, button, card, menu)
  handleBoard.mockClear()
  handleCard.mockClear()
  board.addEventListener('mousedown', handleBoard)
  card.addEventListener('click', handleCard)
  renderHook(() => useStrayPress(canvas))
})
afterEach(() => document.body.replaceChildren())

const placeButton = (left: number) =>
  vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, 90, 40, 20))

describe('ボタンを続けて押し、1回目でボタンが消えたとき', () => {
  beforeEach(() => button.addEventListener('click', () => button.remove()))

  it('ボードに届いた2回目は、何回続いても無視する', () => {
    press(button, { time: 0 })
    press(board, { time: 150 })
    press(board, { time: 400 })
    press(board, { time: 700 })
    expect(handleBoard).not.toHaveBeenCalled()
  })

  it.each([
    ['間が空いたとき', { time: 600 }],
    ['離れた所を押したとき', { time: 150, at: { x: 160, y: 100 } }],
  ])('%sは、ボードの操作にする', (_, options) => {
    press(button, { time: 0 })
    press(board, options)
    expect(handleBoard).toHaveBeenCalledOnce()
  })

  it('ボードを続けて押したときは、どちらもボードに届く', () => {
    press(board, { time: 0 })
    press(board, { time: 150 })
    expect(handleBoard).toHaveBeenCalledTimes(2)
  })
})

describe('ボタンを押してすぐ、そのそばのボードを押したとき', () => {
  it('ボタンが元の所に残っていれば、ボードの操作にする', () => {
    placeButton(80)
    press(button, { time: 0 })
    press(board, { time: 150, at: { x: 100, y: 80 } })
    expect(handleBoard).toHaveBeenCalledOnce()
  })

  it('ボタンが動いていて、押した所から無くなっていれば、無視する', () => {
    placeButton(80)
    press(button, { time: 0 })
    placeButton(200)
    press(board, { time: 150 })
    expect(handleBoard).not.toHaveBeenCalled()
  })
})

describe('メニューの項目を続けて押したとき', () => {
  const pressItem = () => press(menu.firstElementChild!, { time: 0 })

  it('1回目でメニューが閉じたら、下にあるボタンに届いた2回目は無視する', () => {
    pressItem()
    menu.remove()
    press(card, { time: 150 })
    expect(handleCard).not.toHaveBeenCalled()
    // その後にキーで押した分は届く
    card.click()
    expect(handleCard).toHaveBeenCalledOnce()
  })

  it('開いたままなら、続けて押せる', () => {
    pressItem()
    press(card, { time: 150 })
    expect(handleCard).toHaveBeenCalledOnce()
  })
})

describe('ダブルクリックの1回目が、ボードの外だったとき', () => {
  const doubleClick = (first: Element) => {
    const handler = vi.fn()
    board.addEventListener('dblclick', handler)
    press(first, { time: 0 })
    press(board, { time: 150 })
    board.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))
    return handler
  }

  it('道具が残っていても、ボードのダブルクリックにしない', () => {
    placeButton(80)
    expect(doubleClick(button)).not.toHaveBeenCalled()
  })

  it('どちらもボードの上なら、そのまま届く', () => {
    expect(doubleClick(board)).toHaveBeenCalledOnce()
  })
})

describe('ボードを続けて2回押したときのダブルクリック', () => {
  const handleDouble = vi.fn()
  const send = (type: string, x: number, buttons = 1) =>
    board.dispatchEvent(
      new PointerEvent(type, { bubbles: true, clientX: x, clientY: 100, buttons, detail: 2 })
    )

  beforeEach(() => {
    handleDouble.mockClear()
    board.addEventListener('dblclick', handleDouble)
    press(board, { time: 0 })
  })

  it('2回目に押したまま引いたら、文字を書き始めない', () => {
    press(board, { time: 150 })
    send('pointermove', 160)
    send('dblclick', 160, 0)
    expect(handleDouble).not.toHaveBeenCalled()
  })

  it('少し揺れただけなら、ふつうのダブルクリックにする', () => {
    press(board, { time: 150 })
    send('pointermove', 102)
    send('dblclick', 102, 0)
    expect(handleDouble).toHaveBeenCalledOnce()
  })
})
