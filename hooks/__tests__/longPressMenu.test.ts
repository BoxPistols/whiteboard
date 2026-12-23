import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useBoardMenu } from '@/hooks/canvas/useBoardMenu'
import { useInteractionRules } from '@/hooks/canvas/useInteractionRules'
import { useTouchGestures } from '@/hooks/canvas/useTouchGestures'
import { installInteractionPolicy } from '@/lib/canvas/interaction'
import { EDITOR_LABELS } from '@/lib/editor/labels'
import { selectObjects } from '@/lib/editor/objectGraph'
import { sortBySelectionOrder, updateSelectionOrder } from '@/lib/editor/selectionOrder'
import { useCanvasStore } from '@/lib/store'
import { setupCanvasContext } from '@/tests/canvasContext'
import { createFinger, type Point } from '@/tests/pointer'

const LONG_ENOUGH_MS = 600

let canvas: fabric.Canvas
let finger: ReturnType<typeof createFinger>
let menu: { current: ReturnType<typeof useBoardMenu> }

const put = (left: number): fabric.Rect => {
  const rect = new fabric.Rect({ left, top: 100, width: 80, height: 80, fill: '#ffffff' })
  canvas.add(rect)
  return rect
}
const centerOf = (obj: fabric.Object): Point => {
  const { left, top, width, height } = obj.getBoundingRect(true)
  return { x: left + width / 2, y: top + height / 2 }
}
const isSame = (a: fabric.Object[], b: fabric.Object[]): boolean =>
  a.length === b.length && a.every((obj) => b.includes(obj))
const labels = () => menu.current.menu?.groups.flat().map(({ label }) => label) ?? []
const choose = (label: string) => {
  const item = menu.current.menu?.groups.flat().find((i) => i.label === label)
  act(() => menu.current.select(item?.id ?? ''))
}
const longPress = (at: Point) => {
  finger.start(at)
  act(() => vi.advanceTimersByTime(LONG_ENOUGH_MS))
  act(() => finger.end())
}

installInteractionPolicy()
setupCanvasContext()
beforeEach(() => {
  vi.useFakeTimers()
  const element = document.createElement('canvas')
  document.body.append(element)
  canvas = new fabric.Canvas(element, { width: 390, height: 700, preserveObjectStacking: true })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  finger = createFinger(canvas)
  useCanvasStore.setState({
    fabricCanvas: canvas,
    selectedTool: 'select',
    layers: [],
    openGroupIds: [],
    componentEdit: null,
  })
  menu = renderHook(() => {
    useInteractionRules(canvas)
    useTouchGestures(canvas)
    return useBoardMenu(canvas)
  }).result
  canvas.getSelectionElement().addEventListener('contextmenu', (e) =>
    menu.current.open({
      nativeEvent: e,
      clientX: e.clientX,
      clientY: e.clientY,
      preventDefault: () => e.preventDefault(),
    } as unknown as React.MouseEvent)
  )
})
afterEach(() => {
  canvas.dispose()
  document.body.replaceChildren()
  useCanvasStore.setState({ fabricCanvas: null })
  vi.useRealTimers()
})

describe('指の長押しで、選択に足す・外す', () => {
  it('何かを選んでいるときに別の要素を長押しすると、メニューの先頭から足せる', () => {
    const [a, b, c] = [put(10), put(110), put(210)]
    selectObjects(canvas, [a])
    longPress(centerOf(b))
    expect(labels()[0]).toBe(EDITOR_LABELS.addToSelection)
    expect(labels()).not.toContain(EDITOR_LABELS.removeFromSelection)
    choose(EDITOR_LABELS.addToSelection)
    expect(isSame(canvas.getActiveObjects(), [a, b])).toBe(true)

    longPress(centerOf(c))
    choose(EDITOR_LABELS.addToSelection)
    expect(isSame(canvas.getActiveObjects(), [a, b, c])).toBe(true)
  })

  it('足したものは、前から選んでいたものより後に選んだことになる（矢印でつなぐ向きになる）', () => {
    const update = () => updateSelectionOrder(canvas)
    canvas.on('selection:created', update)
    canvas.on('selection:updated', update)
    const [a, b] = [put(10), put(110)]
    selectObjects(canvas, [b])
    longPress(centerOf(a))
    choose(EDITOR_LABELS.addToSelection)
    expect(sortBySelectionOrder(canvas, [a, b])).toEqual([b, a])
  })

  it('まとめて選んでいるものの1つを長押しすると、それだけを外せる', () => {
    const [a, b, c] = [put(10), put(110), put(210)]
    selectObjects(canvas, [a, b, c])
    longPress({ x: 150, y: 140 })
    expect(labels()[0]).toBe(EDITOR_LABELS.removeFromSelection)
    choose(EDITOR_LABELS.removeFromSelection)
    expect(isSame(canvas.getActiveObjects(), [a, c])).toBe(true)
  })

  it('まとめて選んだ枠の中にある、まだ選んでいない要素も足せる', () => {
    const [a, b, c] = [put(10), put(110), put(210)]
    selectObjects(canvas, [a, c])
    longPress({ x: 150, y: 140 })
    choose(EDITOR_LABELS.addToSelection)
    expect(isSame(canvas.getActiveObjects(), [a, b, c])).toBe(true)
  })

  it('何も選んでいないとき、選んでいる1つの上、何もない所では、どちらも出さない', () => {
    const a = put(10)
    const both = [EDITOR_LABELS.addToSelection, EDITOR_LABELS.removeFromSelection]
    const presses: [fabric.Object[], Point][] = [
      [[], centerOf(a)],
      [[a], centerOf(a)],
      [[a], { x: 300, y: 500 }],
    ]
    for (const [selected, at] of presses) {
      selectObjects(canvas, selected)
      longPress(at)
      expect(labels().length).toBeGreaterThan(0)
      expect(labels().filter((label) => both.some((l) => l === label))).toEqual([])
    }
  })

  it('右クリックで開いたメニューには出さない', () => {
    const [a, b] = [put(10), put(110)]
    selectObjects(canvas, [a])
    const { x, y } = centerOf(b)
    act(() => {
      canvas
        .getSelectionElement()
        .dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, cancelable: true }))
    })
    expect(canvas.getActiveObject()).toBe(b)
    expect(labels()).not.toContain(EDITOR_LABELS.addToSelection)
  })

  it('メニューを開いている間に、選んでいた要素が無くなったら、残りだけを選ぶ', () => {
    const [a, b, c] = [put(10), put(110), put(210)]
    selectObjects(canvas, [a, b])
    longPress(centerOf(c))
    canvas.remove(a)
    choose(EDITOR_LABELS.addToSelection)
    expect(isSame(canvas.getActiveObjects(), [b, c])).toBe(true)
  })
})
