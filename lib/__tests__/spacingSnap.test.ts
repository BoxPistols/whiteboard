import { describe, it, expect } from 'vitest'
import { computeSpacingSnap } from '../spacingSnap'
import type { SnapBox } from '../snapping'

const THRESHOLD = 6

// 横に並んだ幅 100・高さ 50 の箱
const boxAt = (left: number, top = 0): SnapBox => ({ left, top, width: 100, height: 50 })
// 縦に並んだ箱に置き換える
const turn = ({ left, top, width, height }: SnapBox): SnapBox => ({
  left: top,
  top: left,
  width: height,
  height: width,
})

describe('computeSpacingSnap（等間隔への吸着）', () => {
  // すき間 50 で並んだ2つ（0〜100 と 150〜250）
  const row = [boxAt(0), boxAt(150)]

  it('並びの後ろで、前と同じすき間になる位置へ寄る', () => {
    expect(computeSpacingSnap(boxAt(296), row, 'h', THRESHOLD)?.delta).toBe(4)
  })

  it('並びの手前で、後ろと同じすき間になる位置へ寄る', () => {
    expect(computeSpacingSnap(boxAt(-153), row, 'h', THRESHOLD)?.delta).toBe(3)
  })

  it('両隣のちょうど真ん中へ寄る', () => {
    const neighbours = [boxAt(0), boxAt(300)]
    expect(computeSpacingSnap(boxAt(148), neighbours, 'h', THRESHOLD)?.delta).toBe(2)
  })

  it('両隣の間に入りきらない大きさなら、真ん中へは寄らない', () => {
    // すき間 60 に、幅 100 の箱
    expect(computeSpacingSnap(boxAt(82), [boxAt(0), boxAt(160)], 'h', THRESHOLD)).toBeNull()
  })

  it('重なりの順ではなく、並んでいる順に見てそろえる', () => {
    expect(computeSpacingSnap(boxAt(296), [...row].reverse(), 'h', THRESHOLD)?.delta).toBe(4)
  })

  it('そろったすき間を、2本の線で示す', () => {
    const active = boxAt(296, 10)
    expect(computeSpacingSnap(active, row, 'h', THRESHOLD)?.guides).toEqual([
      { orientation: 'h', pos: 35, start: 100, end: 150 },
      { orientation: 'h', pos: 35, start: 250, end: 300 },
    ])
  })

  it('縦の並びでも、同じすき間になる位置へ寄る', () => {
    const column = row.map(turn)
    const snap = computeSpacingSnap(turn(boxAt(296)), column, 'v', THRESHOLD)
    expect(snap?.delta).toBe(4)
    expect(snap?.guides[0].orientation).toBe('v')
  })

  it('近い候補が2つあるときは、近いほうへ寄る', () => {
    // 後ろに続く位置は 300、右隣との真ん中は 304
    const crowded = [boxAt(0), boxAt(150), boxAt(458)]
    expect(computeSpacingSnap(boxAt(303), crowded, 'h', THRESHOLD)?.delta).toBe(1)
  })

  it('離れすぎているときは、寄らない', () => {
    expect(computeSpacingSnap(boxAt(290), row, 'h', THRESHOLD)).toBeNull()
  })

  it('違う段にある箱は、並びに数えない', () => {
    const others = [boxAt(0), boxAt(150, 200)]
    expect(computeSpacingSnap(boxAt(296), others, 'h', THRESHOLD)).toBeNull()
  })

  it('くっついて並ぶ箱のすき間 0 は、まねしない', () => {
    const touching = [boxAt(0), boxAt(100)]
    expect(computeSpacingSnap(boxAt(203), touching, 'h', THRESHOLD)).toBeNull()
  })
})
