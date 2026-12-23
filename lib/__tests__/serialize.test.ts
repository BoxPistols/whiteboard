import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { installFractionDigits, serializeCanvas, stringifyCanvas } from '../canvas/serialize'

const DEFAULT_DIGITS = fabric.Object.NUM_FRACTION_DIGITS

const createCanvas = () =>
  new fabric.Canvas(document.createElement('canvas'), { renderOnAddRemove: false })
const reopen = async (canvas: fabric.Canvas) => {
  const next = createCanvas()
  await new Promise<void>((resolve) => next.loadFromJSON(stringifyCanvas(canvas), () => resolve()))
  return next
}

setupCanvasContext()

describe('保存するときの小数', () => {
  beforeEach(() => installFractionDigits())
  afterEach(() => {
    fabric.Object.NUM_FRACTION_DIGITS = DEFAULT_DIGITS
  })

  it('大きな写真を小さくしても、決めた幅のまま保存される', () => {
    const canvas = createCanvas()
    const photo = new fabric.Image(document.createElement('img'), { width: 1600, height: 1067 })
    canvas.add(photo.scale(72 / 1600))
    const [{ width, scaleX }] = serializeCanvas(canvas).objects
    expect(Number(width) * Number(scaleX)).toBeCloseTo(72, 3)
  })

  it('小さくしたペンの線は、何度開き直しても、同じ大きさのまま残る', async () => {
    const canvas = createCanvas()
    const line = new fabric.Path('M 0 0 Q 250.25 40.5 500.75 160.33')
    canvas.add(line.scale(33 / 500.75))
    const once = await reopen(canvas)
    const twice = await reopen(once)
    const sizeOf = (c: fabric.Canvas) => c.getObjects()[0].getScaledWidth()
    expect(sizeOf(once)).toBeCloseTo(line.getScaledWidth(), 3)
    expect(stringifyCanvas(twice)).toBe(stringifyCanvas(once))
  })
})
