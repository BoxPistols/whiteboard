import { describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { enliven, serializeObject } from '../editor/objectGraph'
import { createBoxShape, setShapeBox, type DrawStyle } from '../editor/shapeFactory'
import { setPolygonSize } from '../geometry/polygon'
import { setupCanvasContext } from '@/tests/canvasContext'

const STYLE: DrawStyle = {
  defaults: { fill: '#ffffff', stroke: '#111111', strokeWidth: 2, textFill: '', stickyColor: '' },
  theme: 'light',
}
const box = (width: number, height: number) => ({ left: 100, top: 100, width, height })
const pointsOf = (obj: fabric.Object) =>
  (obj as fabric.Polygon).points!.map(({ x, y }) => [x, y] as const)

setupCanvasContext()

describe('ひし形と三角形の大きさ', () => {
  it.each(['diamond', 'triangle'] as const)(
    '描いている途中で線のようにつぶれても、広げれば元の形になる（%s）',
    (tool) => {
      const direct = createBoxShape(tool, box(140, 100), STYLE)
      const drawn = createBoxShape(tool, box(0, 0), STYLE)
      ;[box(0, 40), box(40, 0), box(1, 1), box(140, 100)].forEach((b) => setShapeBox(drawn, b))
      expect(pointsOf(drawn)).toEqual(pointsOf(direct))
      expect([drawn.width, drawn.height]).toEqual([138, 98])
    }
  )

  it('線の太さより小さく描いても、図形は消えない', async () => {
    const drawn = createBoxShape('diamond', box(20, 20), {
      ...STYLE,
      defaults: { ...STYLE.defaults, strokeWidth: 79 },
    })
    const [reopened] = await enliven([serializeObject(drawn)])
    expect(reopened.width).toBeGreaterThan(0)
    setShapeBox(reopened, box(279, 179))
    expect(pointsOf(reopened)).toEqual([
      [100, 0],
      [200, 50],
      [100, 100],
      [0, 50],
    ])
  })

  it('保存されている、頂点がつぶれた図形は、保存された大きさで開く', async () => {
    const node = serializeObject(createBoxShape('diamond', box(142, 102), STYLE))
    const crushed = { ...node, points: [0, 1, 2, 3].map(() => ({ x: 0, y: 0 })) }
    const [reopened] = await enliven([{ type: 'group', objects: [crushed] }])
    const [shape] = (reopened as fabric.Group).getObjects()
    expect([shape.width, shape.height]).toEqual([140, 100])
    expect(pointsOf(shape)).toEqual(
      (node.points as { x: number; y: number }[]).map((p) => [p.x, p.y])
    )
  })

  it('種類の分からない多角形は、いまの頂点を伸ばす', () => {
    const polygon = new fabric.Polygon([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ])
    setPolygonSize(polygon, 20, 30)
    expect(pointsOf(polygon)).toEqual([
      [0, 0],
      [20, 0],
      [0, 30],
    ])
  })
})
