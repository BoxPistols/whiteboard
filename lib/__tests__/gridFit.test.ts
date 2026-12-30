import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupCanvasContext } from '@/tests/canvasContext'
import type { Layer } from '@/types'
import { getBoardMenu } from '../commands/boardMenu'
import { canRunCommand, runCommand } from '../commands/commands'
import { getSceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'

const store = () => useCanvasStore.getState()
let canvas: fabric.Canvas

const addBox = (
  id: string,
  options: Partial<fabric.IRectOptions>,
  layer: Partial<Layer> = {}
): fabric.Rect => {
  const rect = new fabric.Rect({ width: 33, height: 21, strokeWidth: 0, ...options })
  rect.data = { ...options.data, id }
  canvas.add(rect)
  const made = { id: `l-${id}`, objectId: id, name: id, type: 'RECTANGLE', visible: true }
  const layers = [{ ...made, locked: false, ...layer } as Layer, ...store().layers]
  useCanvasStore.setState({ layers })
  return rect
}

const select = (...objects: fabric.Object[]) => {
  const [first] = objects
  canvas.setActiveObject(
    objects.length > 1 ? new fabric.ActiveSelection(objects, { canvas }) : first
  )
}
const placeOf = (obj: fabric.Object) => {
  const { left, top } = getSceneBox(obj)
  return [left, top].map((v) => Math.round(v * 1000) / 1000 + 0)
}

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null)
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({ fabricCanvas: canvas, gridSize: 25, layers: [] })
})
afterEach(() => {
  localStorage.clear()
  useCanvasStore.setState({
    fabricCanvas: null,
    layers: [],
    gridSize: 10,
    gridEnabled: false,
    gridSnapEnabled: false,
  })
})

describe('グリッドにそろえる', () => {
  it('左上を近い交点へ動かし、大きさは変えない', () => {
    const box = addBox('a', { left: 38, top: -14 })
    select(box)
    expect(runCommand('fitToGrid')).toBe(true)
    expect(placeOf(box)).toEqual([50, -25])
    expect([box.width, box.height]).toEqual([33, 21])
  })

  it('いくつか選んでいるときは、1つずつそろえ、選択を残す', () => {
    const a = addBox('a', { left: 3, top: 3 })
    const b = addBox('b', { left: 90, top: 61 })
    select(a, b)
    runCommand('fitToGrid')
    expect([placeOf(a), placeOf(b)]).toEqual([
      [0, 0],
      [100, 50],
    ])
    expect(canvas.getActiveObjects()).toHaveLength(2)
  })

  it('回した要素は、見た目の左上でそろえる', () => {
    const box = addBox('a', { left: 60, top: 60, angle: 30 })
    select(box)
    runCommand('fitToGrid')
    placeOf(box).forEach((v) => expect(Math.abs(v % 25)).toBe(0))
  })

  it('線は、太さを含めず、端でそろえる', () => {
    const line = new fabric.Line([52, 47, 152, 47], { strokeWidth: 8 })
    line.data = { id: 'line' }
    canvas.add(line)
    select(line)
    runCommand('fitToGrid')
    expect(line.getCenterPoint()).toMatchObject({ x: 100, y: 50 })
  })

  it('フレームは、中身ごと動かす', () => {
    const frame = addBox('f', { left: 4, top: 4, data: { type: 'frame' } }, { type: 'SECTION' })
    const child = addBox('c', { left: 14, top: 14 }, { parentId: 'l-f' })
    select(frame)
    runCommand('fitToGrid')
    expect([placeOf(frame), placeOf(child)]).toEqual([
      [0, 0],
      [10, 10],
    ])
  })

  it('もうそろっているときは、変更として記録しない', () => {
    const box = addBox('a', { left: 50, top: 25 })
    select(box)
    const onModified = vi.fn()
    canvas.on('object:modified', onModified)
    runCommand('fitToGrid')
    expect(onModified).not.toHaveBeenCalled()
    expect(canvas.getActiveObject()).toBe(box)
  })

  it('ロック中のものと、自動で並べた要素には使えない', () => {
    const locked = addBox('a', { left: 3, top: 3, selectable: false })
    select(locked)
    expect(canRunCommand('fitToGrid')).toBe(false)
    const layout = { direction: 'row', gap: 8, padding: 8, align: 'start' } as const
    addBox('f', { width: 200, height: 99, data: { type: 'frame', layout } }, { type: 'SECTION' })
    const child = addBox('c', { left: 8, top: 8 }, { parentId: 'l-f' })
    select(child)
    expect(canRunCommand('fitToGrid')).toBe(false)
  })
})

describe('右クリックメニューのグリッドの項目', () => {
  const items = () => getBoardMenu(false).flat()

  it('選んでいるときは、そろえる操作を出す', () => {
    select(addBox('a', { left: 3, top: 3 }))
    expect(items().map(({ label }) => label)).toContain('グリッドにそろえる')
  })

  it('何も選んでいないときは、表示と吸着を切り替えられ、いまの状態が分かる', () => {
    const checkOf = (name: string) => items().find(({ label }) => label === name)?.isChecked
    expect([checkOf('グリッドを表示'), checkOf('グリッドに合わせて置く')]).toEqual([false, false])
    runCommand('toggleGridSnap')
    expect([checkOf('グリッドを表示'), checkOf('グリッドに合わせて置く')]).toEqual([false, true])
    runCommand('toggleGrid')
    expect(checkOf('グリッドを表示')).toBe(true)
  })
})
