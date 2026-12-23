import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useViewportControls } from '@/hooks/canvas/useViewportControls'
import { usePointerTracking } from '@/hooks/usePointerTracking'
import { installTransformStep } from '@/lib/canvas/transformStep'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createPointer } from '@/tests/pointer'

const BOARD = { left: 200, top: 0, width: 800, height: 600 }

let canvas: fabric.Canvas

const spin = (target: EventTarget, init: WheelEventInit): WheelEvent => {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

installTransformStep()
setupCanvasContext()
beforeEach(() => {
  const element = document.createElement('canvas')
  document.body.append(element)
  canvas = new fabric.Canvas(element, { width: BOARD.width, height: BOARD.height })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({ fabricCanvas: canvas, selectedTool: 'select', zoom: 100 })
  renderHook(() => {
    usePointerTracking()
    useViewportControls(canvas)
  })
})
afterEach(() => {
  canvas.dispose()
  document.body.replaceChildren()
  useCanvasStore.setState({ fabricCanvas: null, showShortcutsModal: false })
})

describe('ピンチと ⌘+ホイール', () => {
  // ボードの左に 200px のパネルがある配置にする
  beforeEach(() => {
    canvas.getSelectionElement().getBoundingClientRect = () => new DOMRect(200, 0, 800, 600)
  })

  it('パネルの上でも、ブラウザに渡さずに、ボードを中央から拡大する', () => {
    const event = spin(document.body, { ctrlKey: true, deltaY: -10, clientX: 50, clientY: 100 })
    expect(event.defaultPrevented).toBe(true)
    const zoom = canvas.getZoom()
    expect(zoom).toBeGreaterThan(1)
    expect(useCanvasStore.getState().zoom).toBe(Math.round(zoom * 100))
    const [, , , , x, y] = canvas.viewportTransform ?? []
    expect((400 - x) / zoom).toBeCloseTo(400)
    expect((300 - y) / zoom).toBeCloseTo(300)
  })

  it('ボードの上では、ポインターの下の点を動かさない', () => {
    spin(canvas.getSelectionElement(), {
      metaKey: true,
      deltaY: -10,
      clientX: 300,
      clientY: 200,
    })
    const [zoom, , , , x, y] = canvas.viewportTransform ?? []
    expect((100 - x) / zoom).toBeCloseTo(100)
    expect((200 - y) / zoom).toBeCloseTo(200)
  })

  it('画面を覆う表示が出ている間は、ブラウザにもボードにも効かせない', () => {
    useCanvasStore.setState({ showShortcutsModal: true })
    expect(spin(document.body, { ctrlKey: true, deltaY: -10 }).defaultPrevented).toBe(true)
    expect(canvas.getZoom()).toBe(1)
  })

  it('パネルの中のふつうのスクロールは止めない', () => {
    expect(spin(document.body, { deltaY: 40 }).defaultPrevented).toBe(false)
    expect(canvas.viewportTransform?.[5]).toBe(0)
  })
})

describe('引きながらのホイール', () => {
  it('動かしている要素は、ポインターの下に付いてくる', () => {
    const rect = new fabric.Rect({ left: 100, top: 100, width: 80, height: 60 })
    canvas.add(rect)
    const pointer = createPointer(canvas)
    pointer.down({ x: 140, y: 130 })
    pointer.move({ x: 200, y: 200 })
    expect(rect.top).toBe(170)
    spin(canvas.getSelectionElement(), { deltaY: 200 })
    expect(rect.top).toBeCloseTo(370)
    pointer.up()
    expect(rect.left).toBeCloseTo(160)
  })
})
