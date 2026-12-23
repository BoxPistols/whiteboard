import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import IconButton from '../IconButton'
import Tooltip from '../Tooltip'

const onUndo = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  render(
    <>
      <IconButton label="元に戻す" shortcut="Ctrl+Z" onClick={onUndo}>
        <svg data-testid="icon" />
      </IconButton>
      <IconButton label="やり直す">
        <svg />
      </IconButton>
      <IconButton label="16px" hasTip={false}>
        16
      </IconButton>
      <Tooltip />
    </>
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  onUndo.mockClear()
})

const button = (name: string) => screen.getByRole('button', { name })
const tip = () => document.querySelector('body > [aria-hidden="true"]')?.textContent
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const moveMouse = (from: Element | null, to: Element | null) => {
  if (from) fireEvent.pointerOut(from, { pointerType: 'mouse', relatedTarget: to })
  if (to) fireEvent.pointerOver(to, { pointerType: 'mouse', relatedTarget: from })
}

describe('マウスで重ねたときの説明', () => {
  it('少し待ってから、名前とキーを body の直下に出す', () => {
    moveMouse(null, screen.getByTestId('icon'))
    wait(299)
    expect(tip()).toBeUndefined()
    wait(1)
    expect(tip()).toBe('元に戻すCtrl+Z')
    moveMouse(screen.getByTestId('icon'), document.body)
    expect(tip()).toBeUndefined()
  })

  it('出ているときに隣へ移ったら、待たずに出す', () => {
    moveMouse(null, button('元に戻す'))
    wait(300)
    // 部品どうしのすき間を通る
    moveMouse(button('元に戻す'), document.body)
    wait(50)
    moveMouse(document.body, button('やり直す'))
    expect(tip()).toBe('やり直す')
  })

  it('押したら消し、離れるまで出さない', () => {
    moveMouse(null, button('元に戻す'))
    wait(300)
    fireEvent.pointerDown(button('元に戻す'), { pointerType: 'mouse' })
    expect(tip()).toBeUndefined()
    moveMouse(button('元に戻す'), screen.getByTestId('icon'))
    wait(1000)
    expect(tip()).toBeUndefined()
    moveMouse(screen.getByTestId('icon'), document.body)
    wait(1000)
    moveMouse(document.body, button('元に戻す'))
    wait(300)
    expect(tip()).toBe('元に戻すCtrl+Z')
  })

  it('名前が文字で見えているボタンには出さない', () => {
    moveMouse(null, button('16px'))
    wait(1000)
    expect(tip()).toBeUndefined()
  })
})

describe('キーで移ったときの説明', () => {
  // jsdom は、キー操作によるフォーカスかを見分けない
  const mockFocusVisible = (isByKey: boolean) => {
    const { matches } = Element.prototype
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      return selector === ':focus-visible' ? isByKey : matches.call(this, selector)
    })
  }

  it('フォーカスが当たったら待たずに出し、外れたら消す', () => {
    mockFocusVisible(true)
    act(() => button('元に戻す').focus())
    expect(tip()).toBe('元に戻すCtrl+Z')
    act(() => button('元に戻す').blur())
    expect(tip()).toBeUndefined()
  })

  it('次のキーを押したら消す', () => {
    mockFocusVisible(true)
    act(() => button('元に戻す').focus())
    fireEvent.keyDown(button('元に戻す'), { key: 'Enter' })
    expect(tip()).toBeUndefined()
  })

  it('キーではないフォーカスでは出さない', () => {
    mockFocusVisible(false)
    act(() => button('元に戻す').focus())
    expect(tip()).toBeUndefined()
  })
})

describe('指で長押ししたときの説明', () => {
  const at = { pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10 }
  const press = () => fireEvent.pointerDown(button('元に戻す'), at)
  const lift = () => {
    fireEvent.pointerUp(button('元に戻す'), at)
    fireEvent.click(button('元に戻す'))
  }

  it('名前を出してしばらく残し、ボタンの操作は行わない', () => {
    press()
    wait(499)
    expect(tip()).toBeUndefined()
    wait(1)
    expect(tip()).toBe('元に戻すCtrl+Z')
    lift()
    expect(onUndo).not.toHaveBeenCalled()
    wait(1499)
    expect(tip()).toBe('元に戻すCtrl+Z')
    wait(1)
    expect(tip()).toBeUndefined()
  })

  it('短く押したときは、いつもどおり操作する', () => {
    press()
    wait(200)
    lift()
    wait(1000)
    expect(onUndo).toHaveBeenCalledOnce()
    expect(tip()).toBeUndefined()
  })

  it('長押しのすぐ後でも、もう一度押せば操作する', () => {
    press()
    wait(500)
    lift()
    press()
    expect(tip()).toBeUndefined()
    lift()
    expect(onUndo).toHaveBeenCalledOnce()
  })

  it('指を動かして画面を送ったときは出さない', () => {
    press()
    fireEvent.pointerMove(button('元に戻す'), { ...at, clientX: 30 })
    wait(1000)
    expect(tip()).toBeUndefined()
  })

  it('端末の長押しのメニューは、載っている行へ渡さない', () => {
    const handleMenu = vi.fn()
    document.body.addEventListener('contextmenu', handleMenu)
    press()
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    act(() => void button('元に戻す').dispatchEvent(event))
    expect(event.defaultPrevented).toBe(true)
    expect(handleMenu).not.toHaveBeenCalled()
    expect(tip()).toBe('元に戻すCtrl+Z')
    document.body.removeEventListener('contextmenu', handleMenu)
  })
})
