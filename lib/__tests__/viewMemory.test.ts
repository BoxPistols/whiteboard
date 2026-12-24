import { beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { centerOn, getViewCenter } from '../canvas/viewport'
import { getLastPageId, rememberView, restoreView } from '../editor/viewMemory'

const STORAGE_KEY = 'twb-views'

const createCanvas = (width = 800, height = 600) => {
  const c = new fabric.Canvas(null, { width, height })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

const savedPageIds = () =>
  Object.keys((JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { views: object }).views)

setupCanvasContext()

describe('viewMemory（見ていた場所を覚える）', () => {
  let canvas: fabric.Canvas

  beforeEach(() => {
    canvas = createCanvas()
  })

  it('ページごとに、見ていた場所と拡大率へ戻る', () => {
    centerOn(canvas, { x: 1000, y: 500 }, 150)
    rememberView(canvas, 'a', ['a', 'b'])
    centerOn(canvas, { x: -200, y: 0 }, 50)
    rememberView(canvas, 'b', ['a', 'b'])

    expect(restoreView(canvas, 'a')).toBe(true)
    expect(getViewCenter(canvas)).toEqual({ x: 1000, y: 500 })
    expect(canvas.getZoom()).toBeCloseTo(1.5)
    expect(restoreView(canvas, 'b')).toBe(true)
    expect(getViewCenter(canvas)).toEqual({ x: -200, y: 0 })
  })

  it('画面の大きさが変わっても、同じ場所が中央に来る', () => {
    centerOn(canvas, { x: 1000, y: 500 }, 100)
    rememberView(canvas, 'a', ['a'])
    const small = createCanvas(390, 700)
    restoreView(small, 'a')
    expect(getViewCenter(small)).toEqual({ x: 1000, y: 500 })
  })

  it('初めて開くページは、前のページの位置を引き継がず、原点を100%で表示する', () => {
    centerOn(canvas, { x: 1000, y: 500 }, 150)
    expect(restoreView(canvas, 'new')).toBe(false)
    expect(canvas.viewportTransform).toEqual([1, 0, 0, 1, 0, 0])
  })

  it('最後に見ていたページが分かる', () => {
    expect(getLastPageId()).toBeUndefined()
    rememberView(canvas, 'a', ['a', 'b'])
    rememberView(canvas, 'b', ['a', 'b'])
    expect(getLastPageId()).toBe('b')
  })

  it('無くなったページの分は、控えから消える', () => {
    rememberView(canvas, 'a', ['a', 'b'])
    rememberView(canvas, 'b', ['b'])
    expect(savedPageIds()).toEqual(['b'])
  })

  it('壊れた控えは無視し、使えるページの分だけを使う', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ views: { a: { x: 'left', y: 0, zoom: 100 }, b: { x: 1, y: 2, zoom: 100 } } })
    )
    expect(restoreView(canvas, 'a')).toBe(false)
    expect(restoreView(canvas, 'b')).toBe(true)
  })

  it('控えが読めない形でも、エラーにならない', () => {
    localStorage.setItem(STORAGE_KEY, '{broken')
    expect(restoreView(canvas, 'a')).toBe(false)
    expect(getLastPageId()).toBeUndefined()
  })
})
