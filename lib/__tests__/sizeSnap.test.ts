import { describe, expect, it } from 'vitest'
import { snapSize } from '../sizeSnap'
import type { SnapBox } from '../snapping'

const box = (left: number, top: number, width: number, height: number): SnapBox => ({
  left,
  top,
  width,
  height,
})

describe('近くの要素と同じ大きさになる所への吸着', () => {
  const active = box(0, 0, 97, 50)

  it('同じ行か同じ列の要素の、いちばん近い大きさまでの差を返す', () => {
    const others = [box(200, 10, 100, 50), box(0, 200, 96, 20), box(300, 300, 97, 20)]
    expect(snapSize(active, others, 'h', 97, 6)?.delta).toBe(-1)
    expect(snapSize(active, [others[2]], 'h', 97, 6)).toBeNull()
    expect(snapSize(active, [box(200, 10, 110, 50)], 'h', 97, 6)).toBeNull()
  })

  it('大きさがそろったら、両方に寸法の線を出し、そろわなかったら出さない', () => {
    const match = snapSize(active, [box(200, 10, 100, 50)], 'h', 97, 6)
    expect(match?.guidesFor(box(0, 0, 100, 50), 5)).toEqual([
      { orientation: 'h', pos: -5, start: 0, end: 100 },
      { orientation: 'h', pos: 5, start: 200, end: 300 },
    ])
    expect(match?.guidesFor(active, 5)).toEqual([])
  })
})
