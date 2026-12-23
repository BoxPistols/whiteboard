import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useActionBoundary } from '@/hooks/canvas/useActionBoundary'
import { useInlineText } from '@/hooks/canvas/useInlineText'
import { useTouchGestures } from '@/hooks/canvas/useTouchGestures'
import { useWritingView } from '@/hooks/canvas/useWritingView'
import { boxToScreen, panBy } from '@/lib/canvas/viewport'
import { createSticky } from '@/lib/editor/sticky'
import { getSceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore } from '@/lib/store'
import { getCaretBox } from '@/lib/text/caret'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor, stopTextEditing } from '@/lib/text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

const WIDTH = 390
const HEIGHT = 840
const KEYBOARD_HEIGHT = 340
const SETTLED_MS = 1000

let canvas: fabric.Canvas
let viewport: EventTarget & { offsetTop: number; height: number }

const store = () => useCanvasStore.getState()
const position = () => canvas.viewportTransform!.slice(4)
const settle = () => vi.advanceTimersByTime(SETTLED_MS)

const setKeyboard = (height: number) => {
  viewport.height = HEIGHT - height
  viewport.dispatchEvent(new Event('resize'))
  settle()
}

const point = (type: string, x: number, y: number) =>
  document.dispatchEvent(
    Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }), {
      pointerId: 1,
      isPrimary: true,
    })
  )

const type = (text: string) => {
  const editor = getActiveEditor(canvas)!
  editor.insertChars(text, undefined as never, editor.selectionStart!, editor.selectionEnd!)
  const end = editor.selectionStart! + Array.from(text).length
  editor.set({ selectionStart: end, selectionEnd: end })
  editor.fire('changed')
  canvas.fire('text:changed', { target: editor })
  settle()
}

// カーソルのある行の、画面上の範囲
const caret = () => {
  const editor = getActiveEditor(canvas)!
  const { left, top, height } = boxToScreen(canvas, getCaretBox(editor, editor.selectionEnd!))
  return { x: left, top, bottom: top + height }
}

const write = (x: number, y: number, text: string) => {
  const target = createTextAt({ x, y })
  store().insertObjects([target])
  startTextEditing(canvas, target)
  settle()
  type(text)
  return target
}

const addSticky = (x: number, y: number) => {
  const sticky = createSticky({ x, y }, '#FEF3B5')
  store().insertObjects([sticky])
  return sticky
}

setupCanvasContext()
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('innerHeight', HEIGHT)
  viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: HEIGHT })
  vi.stubGlobal('visualViewport', viewport)
  document.elementFromPoint = () => null
  // 指を離したことは window に届くため、ボードを文書の中に置く
  const element = document.body.appendChild(document.createElement('canvas'))
  canvas = new fabric.Canvas(element, { width: WIDTH, height: HEIGHT })
  vi.spyOn(canvas.getElement(), 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, WIDTH, HEIGHT)
  )
  useCanvasStore.setState({
    fabricCanvas: canvas,
    currentPageId: 'page-a',
    selectedTool: 'select',
    layers: [],
    components: [],
    componentEdit: null,
    openGroupIds: [],
    history: [],
    historyIndex: -1,
  })
  renderHook(() => {
    useActionBoundary(canvas)
    useTouchGestures(canvas)
    useInlineText(canvas)
    useWritingView(canvas)
  })
})
afterEach(() => {
  settle()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'elementFromPoint')
  document.body.replaceChildren()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('書いている所が見えるように、ボードを動かす', () => {
  it('カーソルが見えている間は動かさない', () => {
    write(20, 820, 'あいう')
    expect(position()).toEqual([0, 0])
  })

  it('画面の右へ書き進むと、横に付いてくる。書き終えても戻さない', () => {
    write(300, 300, 'あいうえおかき')
    expect(caret().x).toBeLessThanOrEqual(WIDTH)
    const [x, y] = position()
    expect(x).toBeLessThan(0)
    expect(y).toBe(0)
    stopTextEditing(canvas)
    settle()
    expect(position()).toEqual([x, y])
  })

  it('浮かせた道具の下に入ったときも動かす', () => {
    const dock = document.createElement('div')
    dock.dataset.overlay = 'bottom'
    vi.spyOn(dock, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 760, WIDTH, 80))
    document.body.append(dock)
    document.elementFromPoint = () => dock
    write(20, 780, 'あ')
    expect(caret().bottom).toBeLessThanOrEqual(760)
  })

  it('使う人が画面を動かしても、続きを打つまでは、そのままにする', () => {
    write(20, 300, 'あ')
    panBy(canvas, 0, -900)
    settle()
    expect(position()).toEqual([0, -900])
    type('い')
    expect(caret().top).toBeGreaterThanOrEqual(0)
  })

  it('端末のキーボードに隠れない所へ動かし、行を足すたびに付いてくる', () => {
    write(20, 700, 'あ')
    setKeyboard(KEYBOARD_HEIGHT)
    expect(caret().bottom).toBeLessThanOrEqual(HEIGHT - KEYBOARD_HEIGHT)
    for (let i = 0; i < 4; i++) {
      type('\nい')
      expect(caret().bottom).toBeLessThanOrEqual(HEIGHT - KEYBOARD_HEIGHT)
    }
  })

  it('キーボードが出ているときは、折り返した行の右端まで見せる', () => {
    const text = write(100, 300, 'あ')
    setKeyboard(KEYBOARD_HEIGHT)
    type('いうえおかきくけこさしすせそたちつてと')
    const { left, width } = boxToScreen(canvas, getSceneBox(text))
    expect(text.textLines).toHaveLength(2)
    expect(left).toBeGreaterThanOrEqual(0)
    expect(left + width).toBeLessThanOrEqual(WIDTH)
  })
})

describe('書き終えたら、キーボードのために動かしたボードを戻す', () => {
  // 下の方に書いて、キーボードの分だけボードを動かしておく
  const writeLow = () => {
    const text = write(20, 700, 'あ')
    setKeyboard(KEYBOARD_HEIGHT)
    const [, y] = position()
    expect(y).toBeLessThan(-100)
    return { text, y }
  }

  it('キーボードが閉じてから戻す', () => {
    const { y } = writeLow()
    stopTextEditing(canvas)
    settle()
    expect(position()).toEqual([0, y])
    setKeyboard(0)
    expect(position()).toEqual([0, 0])
  })

  it('押している間と、離した直後は動かさない', () => {
    const { y } = writeLow()
    point('pointerdown', 100, 100)
    stopTextEditing(canvas)
    setKeyboard(0)
    expect(position()).toEqual([0, y])
    point('pointerup', 100, 100)
    vi.advanceTimersByTime(300)
    expect(position()).toEqual([0, y])
    settle()
    expect(position()).toEqual([0, 0])
  })

  it('押した要素をそのまま引いたときは、いま見えている所のままにする', () => {
    const { y } = writeLow()
    point('pointerdown', 100, 100)
    stopTextEditing(canvas)
    setKeyboard(0)
    point('pointerup', 160, 180)
    settle()
    expect(position()).toEqual([0, y])
  })

  it('続けて次の文字を書き始めたら、それを書き終えてから戻す', () => {
    const { y } = writeLow()
    stopTextEditing(canvas)
    write(20, 710, 'い')
    expect(position()[1]).toBeLessThanOrEqual(y)
    stopTextEditing(canvas)
    setKeyboard(0)
    expect(position()).toEqual([0, 0])
  })

  it.each([
    ['画面を動かした', () => panBy(canvas, 0, 40)],
    ['拡大した', () => canvas.setZoom(1.5)],
    ['ページを替えた', () => useCanvasStore.setState({ currentPageId: 'page-b' })],
  ])('書いている途中に%sときは、戻さない', (_, change) => {
    writeLow()
    change()
    const after = position()
    stopTextEditing(canvas)
    setKeyboard(0)
    expect(position()).toEqual(after)
  })

  it('選んでいる要素が隠れるときは、隠れない所まで戻す', () => {
    const low = addSticky(200, HEIGHT + 60)
    writeLow()
    stopTextEditing(canvas)
    canvas.setActiveObject(low)
    setKeyboard(0)
    const { top, height } = boxToScreen(canvas, getSceneBox(low))
    expect(top + height).toBeCloseTo(HEIGHT)
    expect(position()[1]).toBeLessThan(0)
  })

  it('端が少し隠れるだけなら、元の位置まで戻す', () => {
    const low = addSticky(200, HEIGHT - 70)
    writeLow()
    stopTextEditing(canvas)
    canvas.setActiveObject(low)
    setKeyboard(0)
    expect(position()).toEqual([0, 0])
  })

  it('下の道具に重なる所へ続けて書いても、ずれがたまらない', () => {
    for (let i = 0; i < 3; i++) {
      const sticky = addSticky(200, HEIGHT - 20)
      startTextEditing(canvas, sticky)
      settle()
      setKeyboard(KEYBOARD_HEIGHT)
      expect(position()[1]).toBeLessThan(-100)
      stopTextEditing(canvas)
      setKeyboard(0)
      expect(position()).toEqual([0, 0])
    }
  })
})

describe('書いている途中の、指での操作', () => {
  const touch = (type: string, points: [number, number][], ended: [number, number][] = []) => {
    const toTouch = ([clientX, clientY]: [number, number]) => ({ clientX, clientY })
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
      touches: points.map(toTouch),
      changedTouches: (ended.length > 0 ? ended : points).map(toTouch),
    })
    canvas.getSelectionElement().dispatchEvent(event)
  }
  const tap = (x: number, y: number) => {
    touch('touchstart', [[x, y]])
    touch('touchend', [], [[x, y]])
  }
  const select = (start: number, end = start) =>
    getActiveEditor(canvas)!.set({ selectionStart: start, selectionEnd: end })

  it('2本の指で拡大しても、カーソルは触れる前の位置のまま', () => {
    write(20, 300, 'あいうえお')
    select(5)
    touch('touchstart', [[60, 300]])
    select(2) // 1本目の指で、カーソルが動く
    touch('touchstart', [
      [60, 300],
      [160, 300],
    ])
    expect(getActiveEditor(canvas)).toMatchObject({ selectionStart: 5, selectionEnd: 5 })
  })

  it('選んでいた範囲も戻す', () => {
    write(20, 300, 'あいうえお')
    select(1, 4)
    touch('touchstart', [[60, 300]])
    select(2)
    touch('touchstart', [
      [60, 300],
      [160, 300],
    ])
    expect(getActiveEditor(canvas)).toMatchObject({ selectionStart: 1, selectionEnd: 4 })
  })

  it('書いている途中でも、別の付箋をダブルタップすると、そのまま書ける', () => {
    const sticky = addSticky(200, 200)
    write(20, 500, 'あ')
    tap(200, 200)
    expect(getActiveEditor(canvas)).toBeNull()
    vi.advanceTimersByTime(100)
    tap(200, 200)
    expect(getActiveEditor(canvas)).not.toBeNull()
    expect(sticky.data?.label).toBeDefined()
  })
})
