import { describe, expect, it } from 'vitest'
import { createElbowPathData, roundCorners } from '../geometry/elbowPath'

const LINE = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 80 },
]

describe('かぎ形の線のパス', () => {
  it('角を 8px 丸め、短い所では、その半分までにする', () => {
    const long = roundCorners(LINE)
    expect(long[1]).toEqual({ x: 92, y: 0 })
    expect(long[long.length - 2]).toEqual({ x: 100, y: 8 })
    const short = roundCorners([LINE[0], LINE[1], { x: 100, y: 6 }])
    expect(short[1]).toEqual({ x: 97, y: 0 })
  })

  it('矢じりは、最後の線分の向きに付く', () => {
    expect(createElbowPathData(LINE)).toMatch(/M 106 65 L 100 80 L 94 65 Z$/)
    expect(createElbowPathData(LINE, 1, 'none')).not.toContain('Z')
    expect(createElbowPathData(LINE, 1, 'both').match(/Z/g)).toHaveLength(2)
  })
})
