import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useInlineText } from '@/hooks/canvas/useInlineText'
import { useWritingFocus } from '@/hooks/canvas/useWritingFocus'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { FLOATING_ATTRIBUTE } from '@/lib/dom/floating'
import { createSticky } from '@/lib/editor/sticky'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor } from '@/lib/text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

const YELLOW = '#FEF3B5'

let canvas: fabric.Canvas
let isTouch = false

const store = () => useCanvasStore.getState()
const textarea = () => getActiveEditor(canvas)!.hiddenTextarea!
const labels = () => canvas.getObjects().map((o) => o.data?.label?.text ?? null)

// ボードの外にある欄やボタン
const addElement = <K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K] =>
  document.body.appendChild(document.createElement(tag))

const press = (key: string, options: KeyboardEventInit = {}): KeyboardEvent => {
  const target = document.activeElement ?? document.body
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  target.dispatchEvent(e)
  document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
  return e
}

// 入力欄に、1回の入力として書き足す
const type = (text: string) => {
  const input = textarea()
  input.dispatchEvent(new Event('beforeinput'))
  input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end')
  input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: text }))
  vi.advanceTimersByTime(1000)
}

const writeSticky = (): fabric.Rect => {
  const sticky = createSticky({ x: 200, y: 200 }, YELLOW)
  store().insertObjects([sticky])
  startTextEditing(canvas, sticky)
  return sticky
}

setupCanvasContext()
beforeEach(() => {
  vi.useFakeTimers()
  isTouch = false
  vi.stubGlobal('matchMedia', () => ({ matches: isTouch }))
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 800, height: 600 })
  useCanvasStore.setState({
    fabricCanvas: canvas,
    selectedTool: 'select',
    layers: [],
    components: [],
    openGroupIds: [],
    showShortcutsModal: false,
    showTokenManager: false,
    history: [],
    historyIndex: -1,
    isUndoRedoAction: false,
    zoom: 100,
  })
  store().saveHistory()
  renderHook(() => {
    useInlineText(canvas)
    useWritingFocus(canvas)
    useKeyboardShortcuts()
  })
})
afterEach(() => {
  store().clearHistory()
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('書いている途中のフォーカス', () => {
  beforeEach(() => void writeSticky())

  it('どこにも無くなったら、書いている文字へ戻る', () => {
    textarea().blur()
    expect(document.activeElement).toBe(textarea())
  })

  it('ほかの欄やボタンを使っている間は、奪わない', () => {
    const [input, button] = [addElement('input'), addElement('button')]
    input.focus()
    expect(document.activeElement).toBe(input)
    button.focus()
    expect(document.activeElement).toBe(button)
    expect(getActiveEditor(canvas)).not.toBeNull()
  })

  it('欄を Enter で終えたときは、キーを離してから戻る', () => {
    const input = addElement('input')
    input.addEventListener('keydown', () => input.blur())
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(document.activeElement).toBe(document.body)
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
    expect(document.activeElement).toBe(textarea())
  })

  it('使っていた欄ごと小窓が閉じても、押し終えたら戻る', () => {
    const input = addElement('input')
    input.focus()
    input.remove()
    document.dispatchEvent(new Event('pointerup'))
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(textarea())
  })

  it('開いたメニューからは奪わず、Tab もメニューに任せる', () => {
    const menu = addElement('div')
    menu.tabIndex = -1
    menu.setAttribute(FLOATING_ATTRIBUTE, '')
    menu.addEventListener('keydown', (e) => e.stopPropagation())
    menu.focus()
    document.dispatchEvent(new Event('pointerup'))
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(menu)
    expect(press('Tab').defaultPrevented).toBe(false)
    expect(canvas.getObjects()).toHaveLength(2)
    menu.remove()
    document.dispatchEvent(new Event('pointerup'))
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(textarea())
  })

  it('画面を覆う表示が出ている間は、戻さない', () => {
    useCanvasStore.setState({ showShortcutsModal: true })
    textarea().blur()
    expect(document.activeElement).toBe(document.body)
  })

  it('指の端末で、押さずに外れたとき（キーボードの「完了」）は、書き終える', () => {
    isTouch = true
    type('買い物')
    textarea().blur()
    expect(getActiveEditor(canvas)).toBeNull()
    expect(labels()).toEqual(['買い物'])
  })

  it('指の端末でも、画面を押したために外れたときは、書き続ける', () => {
    isTouch = true
    document.dispatchEvent(new Event('pointerdown'))
    textarea().blur()
    expect(document.activeElement).toBe(textarea())
  })
})

describe('書いている途中のキー', () => {
  beforeEach(() => void writeSticky())

  it('フォーカスがどこにあっても、道具を変えたり消したりしない', () => {
    const button = addElement('button')
    for (const key of ['f', 'Backspace', 'Delete']) {
      button.focus()
      press(key)
      expect(document.activeElement).toBe(textarea())
    }
    expect(store().selectedTool).toBe('select')
    expect(canvas.getObjects()).toHaveLength(2)
  })

  it('ボタンの上の Enter・Space・Tab は、ボタンに任せる', () => {
    const button = addElement('button')
    button.focus()
    for (const key of ['Enter', ' ', 'Tab', 'Shift']) {
      expect(press(key).defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(button)
    }
    expect(getActiveEditor(canvas)).not.toBeNull()
  })

  it('ボタンの上の Esc は、書き終える', () => {
    addElement('button').focus()
    // jsdom では、キーの番号（fabric が見る値）を渡せない
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    Object.defineProperty(e, 'keyCode', { value: 27 })
    document.activeElement!.dispatchEvent(e)
    expect(getActiveEditor(canvas)).toBeNull()
  })

  it.each([
    ['Tab', {}],
    ['Enter', { metaKey: true }],
  ])('ほかの欄で押した %s では、次の付箋へ移らない', (key, options) => {
    addElement('input').focus()
    expect(press(key, options).defaultPrevented).toBe(false)
    expect(getActiveEditor(canvas)).not.toBeNull()
    expect(canvas.getObjects()).toHaveLength(2)
  })

  it('変換を確定するキーでは、書き終えない', () => {
    const e = new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true })
    Object.defineProperty(e, 'keyCode', { value: 229 })
    textarea().dispatchEvent(e)
    press('Tab', { isComposing: true })
    expect(getActiveEditor(canvas)).not.toBeNull()
  })

  it('倍率のキーは、書いている間も、ほかの欄でも、ボードに効く', () => {
    expect(press('=', { metaKey: true }).defaultPrevented).toBe(true)
    expect(store().zoom).toBeGreaterThan(100)
    addElement('input').focus()
    expect(press('0', { ctrlKey: true, code: 'Digit0' }).defaultPrevented).toBe(true)
    expect(store().zoom).toBe(100)
    expect(getActiveEditor(canvas)).not.toBeNull()
  })

  it('修飾キーの無い ⇧0 や、使い方を見ている間の倍率のキーは、そのまま通す', () => {
    addElement('input').focus()
    expect(press(')', { shiftKey: true, code: 'Digit0' }).defaultPrevented).toBe(false)
    useCanvasStore.setState({ showShortcutsModal: true, zoom: 150 })
    expect(press('0', { metaKey: true, code: 'Digit0' }).defaultPrevented).toBe(false)
    expect(store().zoom).toBe(150)
  })
})

describe('書いている途中の取り消し', () => {
  const undo = () => press('z', { metaKey: true, code: 'KeyZ' })
  const redo = () => press('z', { metaKey: true, shiftKey: true, code: 'KeyZ' })
  const settle = () => vi.advanceTimersByTimeAsync(1000)

  it('打った分から順に戻り、入力は続く', () => {
    writeSticky()
    type('買う物')
    type('、牛乳')
    undo()
    expect(labels()[0]).toBe('買う物')
    expect(getActiveEditor(canvas)).not.toBeNull()
    redo()
    expect(labels()[0]).toBe('買う物、牛乳')
    undo()
    type('、卵')
    redo()
    expect(labels()[0]).toBe('買う物、卵')
  })

  it('間を空けずに打った分は、まとめて戻る', () => {
    writeSticky()
    type('あ')
    for (const character of ['い', 'う', 'え']) {
      const input = textarea()
      input.dispatchEvent(new Event('beforeinput'))
      input.setRangeText(character, input.value.length, input.value.length, 'end')
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertText' }))
      vi.advanceTimersByTime(100)
    }
    undo()
    expect(labels()[0]).toBe('あ')
  })

  it('変換は1回で戻り、やめた変換は残らない', () => {
    writeSticky()
    type('前')
    const compose = (...steps: string[]) => {
      const input = textarea()
      const start = input.value.length
      input.dispatchEvent(new CompositionEvent('compositionstart'))
      for (const text of steps) {
        input.dispatchEvent(new Event('beforeinput'))
        input.setRangeText(text, start, input.value.length, 'end')
        input.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText' }))
        vi.advanceTimersByTime(900)
      }
      input.dispatchEvent(new CompositionEvent('compositionend'))
    }
    compose('に', 'にほ', '日本')
    compose('ご', '')
    undo()
    expect(textarea().value).toBe('前')
  })

  it('打った分を戻し終えたら、ボードの操作を戻す', async () => {
    writeSticky()
    store().flushHistory()
    type('あ')
    undo()
    expect(labels()[0]).toBe('')
    expect(getActiveEditor(canvas)).not.toBeNull()
    undo()
    await settle()
    expect(canvas.getObjects()).toHaveLength(0)
  })

  it('置いただけの文字は、それだけを取り除く', async () => {
    store().insertObjects([createSticky({ x: 200, y: 200 }, YELLOW)])
    store().flushHistory()
    const text = createTextAt({ x: 500, y: 200 })
    store().insertObjects([text], { record: false })
    startTextEditing(canvas, text)
    undo()
    await settle()
    expect(getActiveEditor(canvas)).toBeNull()
    expect(canvas.getObjects()).toHaveLength(1)
  })
})
