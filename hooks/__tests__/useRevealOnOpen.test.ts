import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { useCanvasStore } from '@/lib/store'
import { useRevealOnOpen } from '../useRevealOnOpen'

let canvas: fabric.Canvas

const shift = () => canvas.viewportTransform!.slice(4)

// 右のパネルを開く。ボードは、パネルを置いた後に狭くなる
const openPanel = () => {
  renderHook(() => useRevealOnOpen('right'))
  canvas.setDimensions({ width: 500, height: 600 })
  vi.advanceTimersByTime(100)
}

beforeEach(() => {
  vi.useFakeTimers()
  canvas = new fabric.Canvas(null, { width: 800, height: 600 })
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  const rect = new fabric.Rect({ left: 600, top: 200, width: 100, height: 50, strokeWidth: 0 })
  canvas.add(rect)
  canvas.setActiveObject(rect)
  useCanvasStore.setState({ fabricCanvas: canvas })
})
afterEach(() => {
  vi.useRealTimers()
  useCanvasStore.setState({ fabricCanvas: null })
})

describe('パネルを開いたときのボード', () => {
  it('見えていた要素が隠れたら、見える所まで動かす', () => {
    openPanel()
    expect(shift()).toEqual([-216, 0])
  })

  it('離れた場所を見ていたら、動かさない', () => {
    canvas.setViewportTransform([1, 0, 0, 1, -3000, -2000])
    openPanel()
    expect(shift()).toEqual([-3000, -2000])
  })
})
