import { beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import type { Layer } from '@/types'
import { createArrowObject } from '../canvasUtils'
import { reconcileLayers } from '../editor/reconcileLayers'
import { createBoxShape, createLinear, type BoxTool, type DrawStyle } from '../editor/shapeFactory'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const BOX = { left: 0, top: 0, width: 100, height: 60 }

let canvas: fabric.Canvas

const createCanvas = () => {
  const c = new fabric.Canvas(null, { width: 800, height: 600 })
  c.renderAll = () => c
  c.requestRenderAll = () => c
  return c
}

const add = <T extends fabric.Object>(obj: T, id: string): T => {
  obj.data = { ...obj.data, id }
  canvas.add(obj)
  return obj
}

const addShape = (tool: BoxTool, id: string) => add(createBoxShape(tool, BOX, STYLE), id)

const layerOf = (id: string, patch: Partial<Layer> = {}): Layer => ({
  id,
  name: id,
  objectId: id,
  type: 'VECTOR',
  visible: true,
  locked: false,
  ...patch,
})

setupCanvasContext()

describe('reconcileLayers（保存したレイヤーと、実際の要素の食い違いを直す）', () => {
  beforeEach(() => {
    canvas = createCanvas()
  })

  it.each([
    ['rectangle', 'RECTANGLE'],
    ['circle', 'ELLIPSE'],
    ['diamond', 'POLYGON'],
    ['sticky', 'STICKY'],
    ['frame', 'SECTION'],
  ] as const)('%s の種類が違って保存されていたら、%s に直る', (tool, type) => {
    addShape(tool, 'a')
    expect(reconcileLayers(canvas, [layerOf('a', { type: 'TEXT' })])[0].type).toBe(type)
  })

  it('以前の版の矢印は「ペンの線」と記録されているが、矢印に直る', () => {
    // 以前の版が作っていた形（data.type を持たないものがある）
    const path = 'M -50 0 L 35 0 M 35 -6 L 50 0 L 35 6 Z'
    add(createArrowObject(path, { left: 100, top: 100, stroke: '#000000' }), 'arrow')
    expect(reconcileLayers(canvas, [layerOf('arrow')])[0].type).toBe('ARROW')
  })

  it('矢じりの無い線は、線になる', () => {
    add(createLinear('line', { x: 0, y: 0 }, { x: 100, y: 0 }, STYLE), 'line')
    expect(reconcileLayers(canvas, [layerOf('line')])[0].type).toBe('LINE')
  })

  it('手で描いた線は、ペンの線のまま', () => {
    add(new fabric.Path('M 0 0 Q 10 10 20 0 L 30 5'), 'pen')
    expect(reconcileLayers(canvas, [layerOf('pen')])[0].type).toBe('VECTOR')
  })

  it('食い違いが無ければ、レイヤーは作り直されない', () => {
    addShape('rectangle', 'a')
    const layer = layerOf('a', { type: 'RECTANGLE', name: 'ボタン' })
    expect(reconcileLayers(canvas, [layer])[0]).toBe(layer)
  })

  it('要素が無くなったレイヤーは外れ、実体を持たないフォルダは残る', () => {
    addShape('rectangle', 'a')
    const layers = [
      layerOf('folder', { type: 'FRAME' }),
      layerOf('a', { type: 'RECTANGLE', parentId: 'folder' }),
      layerOf('lost', { type: 'RECTANGLE' }),
    ]
    expect(reconcileLayers(canvas, layers).map((l) => l.id)).toEqual(['folder', 'a'])
  })

  it('レイヤーの無い要素には、重ならない名前のレイヤーが作られる', () => {
    addShape('rectangle', 'a')
    addShape('rectangle', 'b')
    const [created, kept] = reconcileLayers(canvas, [
      layerOf('a', { type: 'RECTANGLE', name: '四角 1' }),
    ])
    expect(created).toMatchObject({ objectId: 'b', type: 'RECTANGLE', name: '四角 2' })
    expect(kept.objectId).toBe('a')
  })

  it('IDの無い要素にも、IDとレイヤーが付く', () => {
    const obj = createBoxShape('rectangle', BOX, STYLE)
    obj.data = undefined
    canvas.add(obj)
    const [layer] = reconcileLayers(canvas, [])
    expect(layer.objectId).toBeTruthy()
    expect(obj.data).toMatchObject({ id: layer.objectId })
  })

  it('グループの中の要素のレイヤーは、消えずに残る', () => {
    const a = createBoxShape('rectangle', BOX, STYLE)
    const b = createBoxShape('circle', { ...BOX, left: 200 }, STYLE)
    a.data = { id: 'a' }
    b.data = { id: 'b' }
    add(new fabric.Group([a, b]), 'group')
    const layers = [
      layerOf('group', { type: 'GROUP' }),
      layerOf('b', { type: 'ELLIPSE', parentId: 'group' }),
      layerOf('a', { type: 'RECTANGLE', parentId: 'group' }),
    ]
    expect(reconcileLayers(canvas, layers)).toEqual(layers)
  })

  it('部品の中身のレイヤーは残さず、部品のレイヤーだけにする', () => {
    const inside = createBoxShape('rectangle', BOX, STYLE)
    inside.data = { id: 'inside' }
    add(new fabric.Group([inside], { data: { type: 'instance' } }), 'instance')
    const layers = [layerOf('instance', { type: 'INSTANCE' }), layerOf('inside')]
    expect(reconcileLayers(canvas, layers).map((l) => l.id)).toEqual(['instance'])
  })

  it('描いている途中に保存されて選べなくなっていた要素は、選べるように戻る', () => {
    const obj = addShape('rectangle', 'a')
    obj.set({ selectable: false, evented: false })
    reconcileLayers(canvas, [layerOf('a', { type: 'RECTANGLE' })])
    expect([obj.selectable, obj.evented]).toEqual([true, true])
  })

  it('ロック中のレイヤーの要素は、選べず動かせないままになる', () => {
    const obj = addShape('rectangle', 'a')
    reconcileLayers(canvas, [layerOf('a', { type: 'RECTANGLE', locked: true })])
    expect(obj).toMatchObject({ selectable: false, evented: false, lockMovementX: true })
  })

  it('以前の版で、右クリックから要素だけをロックしたものは、ロックしたまま開く', () => {
    const obj = addShape('rectangle', 'a')
    obj.set({ selectable: false, evented: false, lockMovementX: true })
    const [layer] = reconcileLayers(canvas, [layerOf('a', { type: 'RECTANGLE' })])
    expect(layer.locked).toBe(true)
    expect(obj).toMatchObject({ selectable: false, lockMovementX: true })
  })

  it('フレームは、ロックしていなくても回せないまま', () => {
    const frame = addShape('frame', 'frame')
    reconcileLayers(canvas, [layerOf('frame', { type: 'SECTION' })])
    expect(frame).toMatchObject({ selectable: true, lockRotation: true })
  })
})
