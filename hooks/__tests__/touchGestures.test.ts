import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useTouchGestures } from '@/hooks/canvas/useTouchGestures'
import { useTransformCancel } from '@/hooks/canvas/useTransformCancel'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createFinger } from '@/tests/pointer'

let canvas: fabric.Canvas
let finger: ReturnType<typeof createFinger>

const put = (left: number, top: number): fabric.Rect => {
  const rect = new fabric.Rect({ left, top, width: 80, height: 80, strokeWidth: 0 })
  canvas.add(rect)
  return rect
}

setupCanvasContext()
beforeEach(() => {
  const element = document.createElement('canvas')
  document.body.append(element)
  canvas = new fabric.Canvas(element, { width: 390, height: 700 })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  finger = createFinger(canvas)
  useCanvasStore.setState({ fabricCanvas: canvas, selectedTool: 'select', layers: [] })
  renderHook(() => {
    useTransformCancel(canvas)
    useTouchGestures(canvas)
  })
})
afterEach(() => {
  canvas.dispose()
  document.body.replaceChildren()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('指の操作を端末が打ち切ったとき', () => {
  it('動かしていた要素は元に戻り、次の操作は、つかんだ要素に効く', () => {
    const [a, b] = [put(50, 100), put(220, 100)]
    finger.start({ x: 260, y: 140 })
    finger.move({ x: 260, y: 200 })
    finger.move({ x: 260, y: 240 })
    expect(b.top).toBe(200)
    finger.cancel()
    expect(b.top).toBe(100)

    finger.start({ x: 90, y: 140 })
    finger.move({ x: 90, y: 200 })
    finger.move({ x: 90, y: 390 })
    finger.end()
    expect([a.top, b.top]).toEqual([350, 100])
  })

  it('画面を動かしている途中で打ち切られた後も、次の操作が効く', () => {
    const a = put(50, 100)
    finger.start({ x: 200, y: 500 })
    finger.move({ x: 200, y: 520 })
    finger.move({ x: 200, y: 540 })
    finger.cancel()
    const [, , , , , y = 0] = canvas.viewportTransform ?? []
    expect(y).toBe(40)

    finger.start({ x: 90, y: 180 })
    finger.move({ x: 90, y: 220 })
    finger.end()
    expect(a.top).toBe(140)
  })
})

describe('文字を書いている間に、外へ触れたとき', () => {
  const write = () => {
    const text = new fabric.Textbox('文', { left: 100, top: 100, width: 100 })
    canvas.add(text)
    canvas.setActiveObject(text)
    text.enterEditing()
    return text
  }

  it('触れただけでは書き終えず、離したときに書き終えて選択を外す', () => {
    const text = write()
    finger.start({ x: 300, y: 500 })
    expect(text.isEditing).toBe(true)
    finger.end()
    expect(text.isEditing).toBe(false)
    expect(canvas.getActiveObject()).toBeNull()
  })

  it('そのまま2本の指で拡大しても、書き続けられる', () => {
    const text = write()
    finger.start({ x: 300, y: 500 })
    finger.pinch({ x: 300, y: 500 }, { x: 200, y: 400 })
    finger.pinch({ x: 340, y: 540 }, { x: 160, y: 360 })
    finger.end()
    expect(text.isEditing).toBe(true)
  })

  it('1本の指で引くと、書き終えて画面が動く', () => {
    const text = write()
    finger.start({ x: 300, y: 500 })
    finger.move({ x: 300, y: 540 })
    finger.move({ x: 300, y: 560 })
    finger.end()
    expect(text.isEditing).toBe(false)
    expect(canvas.viewportTransform?.[5]).toBe(60)
  })
})
