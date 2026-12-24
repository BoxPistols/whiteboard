import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useIsWriting } from '@/hooks/canvas/useIsWriting'
import { useSheetFolding } from '@/hooks/useSheetFolding'
import { getOpenSheet, setOpenSheet, toggleAllPanels, togglePanel } from '@/lib/editor/panels'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { startTextEditing } from '@/lib/text/inlineEditor'
import { getActiveEditor } from '@/lib/text/writing'
import { setupCanvasContext } from '@/tests/canvasContext'

const DELAY_MS = 400

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas
let text: fabric.Textbox

const setWide = (matches: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches }) as MediaQueryList)
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const pointer = (type: 'pointerdown' | 'pointerup') =>
  act(() => void window.dispatchEvent(new Event(type)))
const write = () => act(() => void startTextEditing(canvas, text))
const finish = () => act(() => store().commitEdits())

setupCanvasContext()
beforeEach(() => {
  vi.useFakeTimers()
  setWide(false)
  canvas = new fabric.Canvas(document.createElement('canvas'), { width: 390, height: 844 })
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    components: [],
    openGroupIds: [],
    history: [],
    historyIndex: -1,
  })
  setOpenSheet(null)
  text = createTextAt({ x: 100, y: 100 }, { text: 'メモ' })
  store().insertObjects([text])
})
afterEach(() => {
  cleanup()
  store().commitEdits()
  setOpenSheet(null)
  useCanvasStore.setState({ fabricCanvas: null })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('文字を書いている間は、下のパネルをたたむ', () => {
  it('書き始めたらたたみ、書き終えて少したってから開き直す', () => {
    renderHook(() => useSheetFolding(false))
    setOpenSheet('right')
    write()
    expect(getOpenSheet()).toBeNull()
    finish()
    wait(DELAY_MS - 1)
    expect(getOpenSheet()).toBeNull()
    wait(1)
    expect(getOpenSheet()).toBe('right')
  })

  it('開いていなければ、書き終えても開かない', () => {
    renderHook(() => useSheetFolding(false))
    write()
    finish()
    wait(DELAY_MS * 2)
    expect(getOpenSheet()).toBeNull()
  })

  it('押している間は開き直さず、続けて別の文字を書いたときも、書き終えるまで待つ', () => {
    renderHook(() => useSheetFolding(false))
    setOpenSheet('left')
    write()
    pointer('pointerdown')
    finish()
    wait(DELAY_MS * 2)
    expect(getOpenSheet()).toBeNull()
    pointer('pointerup')
    wait(DELAY_MS / 2)
    write()
    wait(DELAY_MS * 2)
    expect(getOpenSheet()).toBeNull()
    finish()
    wait(DELAY_MS)
    expect(getOpenSheet()).toBe('left')
  })

  it('広い画面では、開いたままにする', () => {
    setWide(true)
    renderHook(() => useSheetFolding(true))
    togglePanel('left')
    togglePanel('right')
    write()
    expect(store().showLeftPanel && store().showRightPanel).toBe(true)
  })
})

describe('書いている途中でパネルを開く', () => {
  it.each([
    ['1つを開く', () => togglePanel('left'), 'left'],
    ['まとめて開く', () => toggleAllPanels(), 'right'],
  ] as const)('狭い画面では、書いている文字を確定してから開く（%s）', (_, open, side) => {
    renderHook(() => useSheetFolding(false))
    write()
    act(open)
    expect(getActiveEditor(canvas)).toBeNull()
    expect(getOpenSheet()).toBe(side)
    wait(DELAY_MS * 2)
    expect(getOpenSheet()).toBe(side)
  })

  it('たたんでいる間に別のパネルを開いたら、そちらを残す', () => {
    renderHook(() => useSheetFolding(false))
    setOpenSheet('right')
    write()
    act(() => togglePanel('left'))
    wait(DELAY_MS * 2)
    expect(getOpenSheet()).toBe('left')
  })

  it('広い画面では、書き続けられる', () => {
    setWide(true)
    write()
    togglePanel('right')
    toggleAllPanels()
    expect(getActiveEditor(canvas)).toBe(text)
  })
})

it('書いている途中に表示されたものにも、書いていることが伝わる', () => {
  write()
  const { result } = renderHook(() => useIsWriting(canvas))
  expect(result.current).toBe(true)
  finish()
  expect(result.current).toBe(false)
})
