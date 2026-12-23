import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupCanvasContext } from '@/tests/canvasContext'
import { selectObjects } from '../editor/objectGraph'
import { getSceneBox } from '../geometry/absolute'
import { captureGeometry, createResizer } from '../geometry/resize'
import { useCanvasStore } from '../store'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const rect = (id: string, left: number, top: number, data = {}) =>
  new fabric.Rect({ left, top, width: 100, height: 50, strokeWidth: 0, data: { id, ...data } })

let canvas: fabric.Canvas
const boxOf = (id: string) => {
  const { left, top, width, height } = getSceneBox(
    canvas.getObjects().find((o) => o.data?.id === id)!
  )
  return [left, top, width, height].map(Math.round)
}
const select = (...ids: string[]) => {
  selectObjects(
    canvas,
    canvas.getObjects().filter((o) => ids.includes(o.data?.id ?? ''))
  )
  // パネルの表示を読み直す（値を変えない操作で、いまの状態を読ませる）
  store().updateObjectProperty('opacity', 1)
}

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 800, height: 600 })
  canvas.renderAll = () => canvas
  canvas.requestRenderAll = () => canvas
  canvas.add(rect('a', 0, 0), rect('b', 300, 150))
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [], scaleMode: false })
})
afterEach(() => useCanvasStore.setState({ fabricCanvas: null }))

describe('2つ以上選んだときの位置と大きさ', () => {
  it('選んだ範囲全体の値を出す', () => {
    select('a', 'b')
    expect(store().selectedObjectProps).toMatchObject({
      count: 2,
      left: 0,
      top: 0,
      width: 400,
      height: 200,
    })
  })

  it('X・Y を変えると、並びを保ったまま全体が動く', () => {
    select('a', 'b')
    store().updateObjectProperty('left', 40)
    store().updateObjectProperty('top', 20)
    expect(boxOf('a')).toEqual([40, 20, 100, 50])
    expect(boxOf('b')).toEqual([340, 170, 100, 50])
  })

  it('選んだフレームの中身も、一緒に動く', () => {
    const frame = rect('frame', 0, 300, { type: 'frame' })
    canvas.add(frame, rect('inside', 10, 310))
    const layer = { visible: true, locked: false }
    useCanvasStore.setState({
      layers: [
        { ...layer, id: 'l2', name: '中', objectId: 'inside', type: 'RECTANGLE', parentId: 'l1' },
        { ...layer, id: 'l1', name: '枠', objectId: 'frame', type: 'SECTION' },
      ],
    })
    select('a', 'frame')
    store().updateObjectProperty('left', 30)
    expect(boxOf('frame')).toEqual([30, 300, 100, 50])
    expect(boxOf('inside')).toEqual([40, 310, 100, 50])
  })

  it('幅を変えると、まわりのつまみで変えたときと同じ結果になる', () => {
    select('a', 'b')
    store().updateObjectProperty('width', 800)
    const byPanel = [boxOf('a'), boxOf('b')]

    canvas.discardActiveObject()
    canvas.clear()
    canvas.add(rect('a', 0, 0), rect('b', 300, 150))
    select('a', 'b')
    createResizer(captureGeometry(canvas.getActiveObject()!))(
      { mode: 'resize', isUniform: false, width: 800 },
      { point: { x: 0, y: 0 }, originX: 'left', originY: 'top' }
    )
    expect(byPanel).toEqual([boxOf('a'), boxOf('b')])
    expect(byPanel[1]).toEqual([600, 150, 200, 50])
  })

  it('縦横比を固定すると、幅だけを変えても高さが付いてくる', () => {
    select('a', 'b')
    store().setLockAspect(true)
    expect(store().selectedObjectProps?.lockAspect).toBe(true)
    store().updateObjectProperty('width', 800)
    expect(store().selectedObjectProps).toMatchObject({ width: 800, height: 400 })
  })
})

describe('2つ以上選んだときの文字の書式', () => {
  const label = (text: string, fontSize: number) => ({
    label: { text, fontSize, align: 'center', bold: false },
  })

  it('文字を持つものが1つでもあれば、文字を持つとみなす', () => {
    select('a', 'b')
    expect(store().selectedObjectProps?.hasText).toBe(false)
    canvas.add(rect('c', 0, 200, label('あ', 32)))
    select('a', 'b', 'c')
    expect(store().selectedObjectProps?.hasText).toBe(true)
  })

  it('文字の無い図形の書式は、そろっているかの判断に入れない', () => {
    canvas.add(rect('c', 0, 200, label('あ', 32)))
    select('a', 'c')
    expect(store().selectedObjectProps?.fontSize).toBe(32)
    expect(store().selectedObjectProps?.mixed).not.toContain('fontSize')
  })

  it('文字の無い図形が混ざっていても、文字に結び付いたトークンを示す', () => {
    canvas.add(rect('c', 0, 200, { ...label('あ', 32), tokenRefs: { textFill: 't1' } }))
    select('a', 'c')
    expect(store().selectedObjectProps?.tokenRefs?.textFill).toBe('t1')
  })

  it('文字を持つものどうしで違えば、混在とする', () => {
    canvas.add(rect('c', 0, 200, label('あ', 32)), rect('d', 200, 200, label('い', 16)))
    select('c', 'd')
    expect(store().selectedObjectProps?.mixed).toContain('fontSize')
  })
})
