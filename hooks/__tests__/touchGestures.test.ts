import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useGroupEditing } from '@/hooks/canvas/useGroupEditing'
import { useInteractionRules } from '@/hooks/canvas/useInteractionRules'
import { useTouchGestures } from '@/hooks/canvas/useTouchGestures'
import { useTransformCancel } from '@/hooks/canvas/useTransformCancel'
import { installInteractionPolicy } from '@/lib/canvas/interaction'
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

const view = () => canvas.viewportTransform?.slice(4)

installInteractionPolicy()
setupCanvasContext()
beforeEach(() => {
  const element = document.createElement('canvas')
  document.body.append(element)
  canvas = new fabric.Canvas(element, { width: 390, height: 700 })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  finger = createFinger(canvas)
  useCanvasStore.setState({
    fabricCanvas: canvas,
    selectedTool: 'select',
    layers: [],
    openGroupIds: [],
  })
  renderHook(() => {
    useInteractionRules(canvas)
    useTransformCancel(canvas)
    useGroupEditing(canvas)
    useTouchGestures(canvas)
  })
})
afterEach(() => {
  vi.useRealTimers()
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

  it.each([
    [
      '画面を動かして',
      () => {
        useCanvasStore.setState({ selectedTool: 'hand' })
        finger.start({ x: 200, y: 500 })
        finger.move({ x: 200, y: 540 })
      },
    ],
    [
      '囲んで',
      () => {
        finger.start({ x: 200, y: 500 })
        finger.move({ x: 200, y: 520 })
        finger.move({ x: 20, y: 60 })
      },
    ],
    ['空いた所に触れて', () => finger.start({ x: 200, y: 500 })],
  ])('%sいる途中で打ち切られた後も、次の操作が効く', (_, act) => {
    const a = put(50, 100)
    act()
    finger.cancel()
    expect(canvas.getActiveObjects()).toEqual([])

    useCanvasStore.setState({ selectedTool: 'select' })
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    finger.start({ x: 90, y: 180 })
    finger.move({ x: 90, y: 220 })
    finger.end()
    expect(a.top).toBe(140)
  })
})

describe('何もない所に触れたとき', () => {
  const surround = () => {
    finger.move({ x: 20, y: 80 })
    finger.move({ x: 320, y: 200 })
    finger.end()
  }

  it('1本の指で引くと、画面は動かさずに、囲んだものを選ぶ', () => {
    const [a, b] = [put(50, 100), put(220, 100)]
    const outside = put(50, 400)
    finger.start({ x: 10, y: 60 })
    surround()
    expect(new Set(canvas.getActiveObjects())).toEqual(new Set([a, b]))
    expect(canvas.getActiveObjects()).not.toContain(outside)
    expect(view()).toEqual([0, 0])
  })

  it('長押ししてから引いても囲み、離すだけならメニューを開く', () => {
    vi.useFakeTimers()
    const openMenu = vi.fn()
    canvas.getSelectionElement().addEventListener('contextmenu', openMenu)
    const [a, b] = [put(50, 100), put(220, 100)]
    finger.start({ x: 10, y: 60 })
    vi.advanceTimersByTime(600)
    surround()
    expect(new Set(canvas.getActiveObjects())).toEqual(new Set([a, b]))
    expect(openMenu).not.toHaveBeenCalled()

    finger.start({ x: 10, y: 60 })
    vi.advanceTimersByTime(600)
    finger.end()
    expect(canvas.getActiveObjects()).toEqual([])
    expect(openMenu).toHaveBeenCalledTimes(1)
  })

  it('触れただけでは選択を変えず、離したときに外す', () => {
    const a = put(50, 100)
    canvas.setActiveObject(a)
    finger.start({ x: 300, y: 500 })
    expect(canvas.getActiveObjects()).toEqual([a])
    finger.end()
    expect(canvas.getActiveObjects()).toEqual([])
  })

  it('2本目の指が触れたら、選択を変えずに画面を動かす', () => {
    const a = put(50, 100)
    canvas.setActiveObject(a)
    finger.start({ x: 300, y: 500 })
    finger.pinch({ x: 300, y: 500 }, { x: 200, y: 500 })
    finger.pinch({ x: 330, y: 540 }, { x: 230, y: 540 })
    finger.end()
    expect(canvas.getActiveObjects()).toEqual([a])
    expect(view()).toEqual([30, 40])
  })

  it('囲み始めた後に2本目の指が触れても、選択を変えずに画面を動かす', () => {
    const [a, b] = [put(50, 100), put(220, 100)]
    canvas.setActiveObject(b)
    finger.start({ x: 10, y: 60 })
    finger.move({ x: 20, y: 80 })
    finger.move({ x: 180, y: 200 })
    finger.pinch({ x: 180, y: 200 }, { x: 280, y: 200 })
    finger.pinch({ x: 180, y: 260 }, { x: 280, y: 260 })
    finger.end()
    expect(canvas.getActiveObjects()).toEqual([b])
    expect(a.top).toBe(100)
    expect(view()).toEqual([0, 60])
  })

  it('手のひらツールでは、1本の指で画面が動く', () => {
    put(50, 100)
    useCanvasStore.setState({ selectedTool: 'hand' })
    finger.start({ x: 10, y: 60 })
    finger.move({ x: 40, y: 90 })
    finger.end()
    expect(canvas.getActiveObjects()).toEqual([])
    expect(view()).toEqual([30, 30])
  })
})

describe('グループの中を編集している間に、外に触れたとき', () => {
  const openGroup = () => {
    const group = new fabric.Group([put(50, 100), put(220, 100)], { data: { id: 'group' } })
    canvas.remove(...canvas.getObjects())
    canvas.add(group)
    useCanvasStore.getState().enterGroup(group)
    return useCanvasStore.getState().openGroupIds
  }

  it('たたくと、グループを閉じる', () => {
    expect(openGroup()).toHaveLength(1)
    finger.start({ x: 300, y: 500 })
    expect(useCanvasStore.getState().openGroupIds).toHaveLength(1)
    finger.end()
    expect(useCanvasStore.getState().openGroupIds).toEqual([])
  })

  it('2本の指で画面を動かしても、グループは開いたまま', () => {
    const opened = openGroup()
    finger.start({ x: 300, y: 500 })
    finger.pinch({ x: 300, y: 500 }, { x: 200, y: 500 })
    finger.pinch({ x: 300, y: 560 }, { x: 200, y: 560 })
    finger.end()
    expect(useCanvasStore.getState().openGroupIds).toEqual(opened)
    expect(view()).toEqual([0, 60])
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

  it('1本の指で引くと、書き終えて囲む', () => {
    const shape = put(220, 300)
    const text = write()
    finger.start({ x: 330, y: 500 })
    finger.move({ x: 320, y: 480 })
    finger.move({ x: 210, y: 280 })
    finger.end()
    expect(text.isEditing).toBe(false)
    expect(canvas.getActiveObjects()).toEqual([shape])
    expect(view()).toEqual([0, 0])
  })
})
