import { afterEach, describe, it, expect, vi } from 'vitest'
import { getViewBounds, placeNear, type Placement } from '../dom/placement'

const SCREEN = { left: 0, top: 0, right: 1000, bottom: 800 }
const SIZE = { width: 200, height: 100 }

// 幅 60・高さ 40 のボタン
const buttonAt = (left: number, top: number) => ({
  left,
  top,
  right: left + 60,
  bottom: top + 40,
})

const place = (anchor: ReturnType<typeof buttonAt>, placement: Placement, size = SIZE) =>
  placeNear(anchor, size, SCREEN, placement)

describe('placeNear（小窓を置く位置）', () => {
  it('下に開くときは、ボタンの下端からすき間を空けて置く', () => {
    expect(place(buttonAt(400, 300), { side: 'bottom', align: 'start', gap: 12 }).top).toBe(352)
  })

  it('上に開くときは、ボタンの上端からすき間を空けて置く', () => {
    expect(place(buttonAt(400, 300), { side: 'top', align: 'start', gap: 12 }).top).toBe(188)
  })

  it.each([
    ['start', 400],
    ['center', 330],
    ['end', 260],
  ] as const)('横は align の「%s」でそろえる', (align, left) => {
    expect(place(buttonAt(400, 300), { side: 'bottom', align }).left).toBe(left)
  })

  it('下に入りきらないときは、上へ回る', () => {
    expect(place(buttonAt(400, 740), { side: 'bottom', align: 'start', gap: 12 }).top).toBe(628)
  })

  it('上に入りきらないときは、下へ回る', () => {
    expect(place(buttonAt(400, 20), { side: 'top', align: 'start', gap: 12 }).top).toBe(72)
  })

  it.each([
    ['下', 'top', 20, 104],
    ['上', 'bottom', 740, 596],
  ] as const)('%sへ回ったときは、反対側用のすき間を使う', (_, side, anchorTop, top) => {
    const placement = { side, align: 'start', gap: 12, flipGap: 44 } as const
    expect(place(buttonAt(400, anchorTop), placement).top).toBe(top)
  })

  it('上下のどちらにも入りきらないときは、指定した側のまま範囲に収める', () => {
    const tall = { width: 200, height: 600 }
    expect(place(buttonAt(400, 380), { side: 'bottom', align: 'start' }, tall).top).toBe(192)
    expect(place(buttonAt(400, 380), { side: 'top', align: 'start' }, tall).top).toBe(8)
  })

  it('左右にはみ出すときは、端から 8 の所まで内側へずらす', () => {
    expect(place(buttonAt(10, 300), { side: 'bottom', align: 'center' }).left).toBe(8)
    expect(place(buttonAt(930, 300), { side: 'bottom', align: 'center' }).left).toBe(792)
  })

  it('範囲より大きいときは、左上をそろえて先頭が見えるようにする', () => {
    const huge = { width: 1200, height: 900 }
    expect(place(buttonAt(400, 300), { side: 'bottom', align: 'center' }, huge)).toEqual({
      left: 8,
      top: 8,
    })
  })
})

describe('getViewBounds（見えている範囲）', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('端末のキーボードが出ている間は、その分だけ狭くなる', () => {
    vi.stubGlobal('visualViewport', { offsetLeft: 0, offsetTop: 40, width: 390, height: 500 })
    expect(getViewBounds()).toEqual({ left: 0, top: 40, right: 390, bottom: 540 })
  })
})
