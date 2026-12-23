import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { boxesOverlap, getSceneBox } from '../geometry/absolute'
import { getVisibleBox } from '../canvas/viewport'
import { createLayersFor } from '../editor/layerFactory'
import { selectLayers } from '../editor/layerSelection'
import { selectObjects } from '../editor/objectGraph'
import { selectedObjectsOf } from '../editor/objectProps'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()

let canvas: fabric.Canvas

const createCanvas = () => {
  const c = new fabric.Canvas(null, { width: 800, height: 600 })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

const addShape = (id: string, left = 0) => {
  const rect = new fabric.Rect({ left, top: 0, width: 100, height: 50, strokeWidth: 0 })
  rect.data = { id }
  canvas.add(rect)
  useCanvasStore.setState((s) => ({ layers: [...createLayersFor(rect), ...s.layers] }))
  return rect
}

// 指定した要素をグループにまとめ、グループのIDを返す
const groupOf = (...ids: string[]): string => {
  const objects = canvas.getObjects().filter((o) => ids.includes(o.data?.id ?? ''))
  selectObjects(canvas, objects)
  store().groupSelection()
  const id = canvas.getActiveObject()?.data?.id as string
  canvas.discardActiveObject()
  return id
}

const selectedIds = (): string[] => {
  const active = canvas.getActiveObject()
  return active ? selectedObjectsOf(active).map((o) => o.data?.id as string) : []
}

setupCanvasContext()

describe('selectLayers（レイヤーの一覧からの選択）', () => {
  beforeEach(() => {
    canvas = createCanvas()
    useCanvasStore.setState({
      fabricCanvas: canvas,
      layers: [],
      selectedLayerIds: [],
      openGroupIds: [],
      componentEdit: null,
    })
  })
  afterEach(() => useCanvasStore.setState({ fabricCanvas: null, openGroupIds: [] }))

  it('レイヤーを選ぶと、ボードの要素も選ばれる', () => {
    addShape('a')
    addShape('b', 200)
    selectLayers(['b'])
    expect(selectedIds()).toEqual(['b'])
    expect(store().selectedLayerIds).toEqual(['b'])
  })

  it('いくつか選ぶと、ボードでもまとめて選ばれる', () => {
    addShape('a')
    addShape('b', 200)
    addShape('c', 400)
    selectLayers(['a', 'c'])
    expect(canvas.getActiveObject()?.type).toBe('activeSelection')
    expect(selectedIds()).toEqual(['a', 'c'])
  })

  it('何も選ばないと、ボードの選択も外れる', () => {
    selectObjects(canvas, [addShape('a')])
    selectLayers([])
    expect(canvas.getActiveObject()).toBeNull()
    expect(store().selectedLayerIds).toEqual([])
  })

  it('フォルダを選ぶと、入れ子のフォルダの中まで、すべての要素が選ばれる', () => {
    addShape('a')
    addShape('b', 200)
    addShape('c', 400)
    store().groupLayersIntoFolder(['a'])
    store().groupLayersIntoFolder([store().selectedLayerIds[0], 'b'])
    const outer = store().selectedLayerIds
    canvas.discardActiveObject()
    selectLayers(outer)
    expect(selectedIds()).toEqual(['a', 'b'])
    expect(store().selectedLayerIds).toEqual(outer)
  })

  it('空のフォルダを選ぶと、一覧でだけ選ばれる', () => {
    selectObjects(canvas, [addShape('a')])
    store().createFolder()
    const folder = store().layers.find((l) => l.type === 'FRAME')!
    selectLayers([folder.id])
    expect(canvas.getActiveObject()).toBeNull()
    expect(store().selectedLayerIds).toEqual([folder.id])
  })

  it('ロック中のものも、1つだけなら選べる', () => {
    addShape('a')
    store().toggleLayerLock('a')
    selectLayers(['a'])
    expect(selectedIds()).toEqual(['a'])
  })

  it('いくつか選ぶと、ロック中のものはボードの選択に入らないが、一覧では選ばれたまま', () => {
    addShape('a')
    addShape('b', 200)
    addShape('c', 400)
    store().toggleLayerLock('b')
    selectLayers(['a', 'b', 'c'])
    expect(selectedIds()).toEqual(['a', 'c'])
    expect(store().selectedLayerIds).toEqual(['a', 'b', 'c'])
  })

  it('グループの中のものを選ぶと、グループが開いて、その要素だけが選ばれる', () => {
    addShape('a')
    addShape('b', 200)
    const group = groupOf('a', 'b')
    selectLayers(['b'])
    expect(store().openGroupIds).toEqual([group])
    expect(selectedIds()).toEqual(['b'])
  })

  it('入れ子のグループの中のものを選ぶと、外側から順に開く', () => {
    addShape('a')
    addShape('b', 200)
    addShape('c', 400)
    const inner = groupOf('a', 'b')
    const outer = groupOf(inner, 'c')
    selectLayers(['a'])
    expect(store().openGroupIds).toEqual([outer, inner])
    expect(selectedIds()).toEqual(['a'])
  })

  it('開いているグループの外を選ぶと、グループが閉じる', () => {
    addShape('a')
    addShape('b', 200)
    addShape('c', 400)
    const group = groupOf('a', 'b')
    selectLayers(['a'])
    selectLayers(['c'])
    expect(store().openGroupIds).toEqual([])
    expect(selectedIds()).toEqual(['c'])
    expect(canvas.getObjects().map((o) => o.data?.id)).toEqual([group, 'c'])
  })

  it('画面の外にある要素を選ぶと、拡大率を変えずに、見える所まで画面が動く', () => {
    const far = addShape('far', 5000)
    canvas.setZoom(2)
    selectLayers(['far'])
    expect(boxesOverlap(getSceneBox(far), getVisibleBox(canvas))).toBe(true)
    expect(canvas.getZoom()).toBe(2)
  })

  it('見えている要素を選んでも、画面は動かない', () => {
    addShape('a')
    const before = [...canvas.viewportTransform!]
    selectLayers(['a'])
    expect(canvas.viewportTransform).toEqual(before)
  })
})
