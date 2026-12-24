import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { objectAt, objectUnder, pickObject } from '../canvas/hitTest'
import { isTouchedByBox } from '../canvas/marqueeTouch'
import { trackPointer } from '../dom/pointer'
import { createBoxShape, createLinear, type BoxTool, type DrawStyle } from '../editor/shapeFactory'
import type { SceneBox } from '../geometry/absolute'
import { setLabel } from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import type { Layer } from '@/types'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}

let canvas: fabric.Canvas
let untrack: () => void

const add = <T extends fabric.Object>(obj: T): T => {
  canvas.add(obj)
  return obj
}
const box = (left: number, top: number, width: number, height: number): SceneBox => ({
  left,
  top,
  width,
  height,
})
const shape = (area: SceneBox, tool: BoxTool = 'rectangle') =>
  add(createBoxShape(tool, area, STYLE))
const hollow = (area: SceneBox, tool: BoxTool = 'rectangle') =>
  add(createBoxShape(tool, area, STYLE).set({ fill: 'transparent' }))
const pen = (path: string) =>
  add(new fabric.Path(path, { fill: '', stroke: '#111111', strokeWidth: 2 }))
const at = (x: number, y: number) => objectAt(canvas, { x, y })

const touch = () =>
  window.dispatchEvent(
    Object.assign(new MouseEvent('pointerdown'), { pointerType: 'touch', pointerId: 1 })
  )

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { width: 800, height: 600 })
  // 描画の予約が、テストの終了後に実行されないようにする
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({ fabricCanvas: canvas, layers: [] })
  untrack = trackPointer()
})
afterEach(() => {
  // 直前に触れたのが指かどうかを、次のテストに残さない
  window.dispatchEvent(Object.assign(new MouseEvent('pointerdown'), { pointerType: 'mouse' }))
  untrack()
  canvas.dispose()
})

describe('なぞった位置の要素', () => {
  it('小さなもののすぐ外側は、押したときだけ当たりにする。並んだ隣まで消さないようにするため', () => {
    touch()
    const [first, second] = [shape(box(100, 100, 40, 40)), shape(box(148, 100, 40, 40))]
    const next = { x: 135, y: 120 }
    const isNotFirst = (obj: fabric.Object) => obj !== first
    expect(objectAt(canvas, next, isNotFirst)).toBe(second)
    expect(objectUnder(canvas, next, () => true)).toBe(first)
    expect(objectUnder(canvas, next, isNotFirst)).toBeNull()
  })

  it('細い線は、指でなぞった近くにあれば当たりにする', () => {
    touch()
    const line = add(createLinear('line', { x: 100, y: 100 }, { x: 300, y: 100 }, STYLE))
    expect(objectUnder(canvas, { x: 200, y: 110 }, () => true)).toBe(line)
    expect(objectUnder(canvas, { x: 200, y: 120 }, () => true)).toBeNull()
  })
})

describe('押した位置の要素', () => {
  it('塗りの無い図形は、縁の近くと文字の上だけでつかむ。囲んだ中にあるものは、そのまま選べる', () => {
    const inner = shape(box(140, 140, 60, 60))
    const outer = hollow(box(100, 100, 300, 200))
    expect(at(170, 170)).toBe(inner)
    expect(at(300, 150)).toBeNull()
    for (const y of [94, 100, 107]) expect(at(300, y)).toBe(outer)
    expect(at(300, 92)).toBeNull()
    setLabel(outer, { text: '文字' })
    expect(at(250, 200)).toBe(outer)
    expect(at(330, 200)).toBeNull()
  })

  it('選択中の図形は、塗りが無くても枠の中のどこでもつかめる。中のものを押せば、そちらになる', () => {
    const inner = shape(box(140, 140, 60, 60))
    const outer = hollow(box(100, 100, 300, 200))
    const pick = (x: number, y: number) =>
      pickObject(canvas, canvas.getObjects(), { x, y }, [outer])
    expect(pick(300, 150)).toBe(outer)
    expect(pick(170, 170)).toBe(inner)
  })

  it.each<BoxTool>(['circle', 'diamond', 'triangle'])(
    '%s の外側の角では、奥に見えているものを選ぶ',
    (tool) => {
      const back = shape(box(100, 100, 200, 200))
      const front = shape(box(100, 100, 200, 200), tool)
      expect(at(110, 105)).toBe(back)
      expect(at(200, 200)).toBe(front)
    }
  )

  it('グループは中の要素の上でつかむ。部品は、すき間でもつかむ', () => {
    const between = shape(box(260, 100, 80, 80))
    const parts = [shape(box(100, 100, 80, 80)), shape(box(420, 100, 80, 80))]
    parts.forEach((part) => canvas.remove(part))
    const group = add(new fabric.Group(parts))
    expect(at(140, 140)).toBe(group)
    expect(at(300, 140)).toBe(between)
    expect(at(220, 140)).toBeNull()
    group.data = { type: 'instance' }
    expect(at(300, 140)).toBe(group)
  })

  it('ペンの線は、枠ではなく、描いた線の近くでつかむ', () => {
    const line = pen('M 100 300 L 200 100 L 300 300')
    for (const point of [
      [200, 100],
      [150, 200],
      [155, 203],
    ]) {
      expect(at(point[0], point[1])).toBe(line)
    }
    expect(at(200, 250)).toBeNull()
    const flat = pen('M 100 400 L 300 400')
    expect(at(200, 406)).toBe(flat)
    expect(at(200, 410)).toBeNull()
  })

  it('指では、線から14pxまで離れていても選べる', () => {
    const line = pen('M 100 400 L 300 400')
    const arrow = add(createLinear('arrow', { x: 100, y: 200 }, { x: 300, y: 200 }, STYLE))
    expect([at(200, 413), at(200, 213)]).toEqual([null, null])
    touch()
    expect([at(200, 413), at(200, 213)]).toEqual([line, arrow])
    expect(at(200, 418)).toBeNull()
  })

  it('並んだ線は、重なり順ではなく近い方を選ぶ', () => {
    const lower = pen('M 100 400 L 300 400')
    const upper = pen('M 100 410 L 300 410')
    touch()
    expect(at(200, 401)).toBe(lower)
    expect(at(200, 409)).toBe(upper)
  })

  it('指で小さな文字を押したとき、近くの下線ではなく文字を選ぶ。大きな図形の上の線は選べる', () => {
    const text = add(new fabric.Textbox('見出し', { left: 100, top: 100, width: 60, fontSize: 16 }))
    pen('M 90 122 L 170 122')
    shape(box(100, 200, 300, 200))
    const over = pen('M 120 300 L 380 300')
    touch()
    expect(at(130, 109)).toBe(text)
    expect(at(250, 312)).toBe(over)
  })

  it('小さく見えているものは、塗りが無くても枠の中のどこでもつかめる', () => {
    const small = hollow(box(100, 100, 40, 40))
    const large = hollow(box(200, 100, 160, 160))
    expect(at(120, 120)).toBe(small)
    expect(at(280, 180)).toBeNull()
    canvas.setZoom(0.25)
    expect(at(280, 180)).toBe(large)
  })

  it('中身のある白いフレームの奥に隠れたものは選ばない。フレームは縁でつかむ', () => {
    shape(box(60, 60, 80, 60))
    const frame = add(createBoxShape('frame', box(0, 0, 400, 300), STYLE))
    expect(at(100, 90)).toBe(frame)
    const child = shape(box(240, 160, 80, 60))
    const idOf = (obj: fabric.Object): string => obj.data?.id ?? ''
    const layer = (obj: fabric.Object, parentId: string | null): Layer => ({
      id: idOf(obj),
      objectId: idOf(obj),
      name: '',
      type: 'RECTANGLE',
      visible: true,
      locked: false,
      parentId,
    })
    useCanvasStore.setState({ layers: [layer(child, idOf(frame)), layer(frame, null)] })
    expect([at(100, 90), at(59, 90)]).toEqual([null, null])
    expect(at(280, 190)).toBe(child)
    expect(at(200, 300)).toBe(frame)
  })

  it('隣り合う図形の境目では、ちょうど上にある方を選ぶ。何も無ければ、すぐ外側でもつかめる', () => {
    const left = shape(box(100, 100, 100, 100))
    const right = shape(box(200, 100, 100, 100))
    expect(at(198, 150)).toBe(left)
    expect(at(202, 150)).toBe(right)
    expect(at(302, 150)).toBe(right)
    expect(at(306, 150)).toBeNull()
  })
})

describe('囲んだ範囲に触れているか', () => {
  it('塗りの無い図形やペンの線は、見えている所に触れたときだけ選ぶ', () => {
    const outer = hollow(box(100, 100, 300, 200))
    expect(isTouchedByBox(outer, box(200, 150, 60, 60))).toBe(false)
    expect(isTouchedByBox(outer, box(80, 150, 60, 60))).toBe(true)
    setLabel(outer, { text: '文字' })
    expect(isTouchedByBox(outer, box(200, 180, 100, 60))).toBe(true)
    const line = pen('M 100 300 L 200 100 L 300 300')
    expect(isTouchedByBox(line, box(180, 220, 40, 40))).toBe(false)
    expect(isTouchedByBox(line, box(180, 90, 40, 40))).toBe(true)
  })

  it('塗りのある図形は、内側だけを囲んでも選ぶ。角の空いた所では選ばない', () => {
    const triangle = shape(box(100, 100, 200, 200), 'triangle')
    expect(isTouchedByBox(triangle, box(190, 200, 20, 20))).toBe(true)
    expect(isTouchedByBox(triangle, box(100, 100, 40, 40))).toBe(false)
  })
})
