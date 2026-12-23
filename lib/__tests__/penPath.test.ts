import { describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { roundPenPath } from '../geometry/penPath'

const DRAWN = 'M 10.123456 20.987654 Q 30.555555 40.444444 50.333333 60.666666 L 70.1 80.999999'

const layoutOf = (path: fabric.Path) => {
  const { left, top, width, height } = path
  return { left, top, width, height }
}

describe('手描きの線の座標', () => {
  it('小数2桁に丸める', () => {
    const line = new fabric.Path(DRAWN)
    roundPenPath(line)
    expect(line.path).toEqual([
      ['M', 10.12, 20.99],
      ['Q', 30.56, 40.44, 50.33, 60.67],
      ['L', 70.1, 81],
    ])
  })

  it('描いた場所と大きさは変わらず、読み直しても同じになる', () => {
    const line = new fabric.Path(DRAWN, { strokeWidth: 4 })
    const before = layoutOf(line)
    roundPenPath(line)
    const after = layoutOf(line)
    Object.entries(before).forEach(([key, value]) => {
      expect(after[key as keyof typeof after]).toBeCloseTo(value as number, 1)
    })
    const reloaded = new fabric.Path(line.path as unknown as string, { strokeWidth: 4 })
    expect(layoutOf(reloaded)).toEqual(after)
  })
})
