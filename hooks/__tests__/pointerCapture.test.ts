import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { usePointerCapture } from '@/hooks/canvas/usePointerCapture'
import { internalsOf } from '@/lib/canvas/internals'
import { setupCanvasContext } from '@/tests/canvasContext'

describe('ボードを押している間のポインター', () => {
  setupCanvasContext()

  it('ボードが受け取り続ける。押せないボタンの上で離しても、つかまれたままにならない', () => {
    const canvas = new fabric.Canvas(document.createElement('canvas'))
    const { upperCanvasEl } = internalsOf(canvas)
    upperCanvasEl.setPointerCapture = vi.fn()
    const { unmount } = renderHook(() => usePointerCapture(canvas))
    const press = () =>
      upperCanvasEl.dispatchEvent(Object.assign(new MouseEvent('pointerdown'), { pointerId: 7 }))
    press()
    expect(upperCanvasEl.setPointerCapture).toHaveBeenCalledWith(7)
    unmount()
    press()
    expect(upperCanvasEl.setPointerCapture).toHaveBeenCalledTimes(1)
    canvas.dispose()
  })
})
