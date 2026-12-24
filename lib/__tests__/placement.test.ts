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

describe('placeNear（隠したくない範囲があるとき）', () => {
  // 要素の 12 上に浮いたバーの中の、幅 60・高さ 40 のボタン
  const elementAt = (left: number, top: number, width = 160, height = 100) => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
  })
  const above = { side: 'top', align: 'center', gap: 12 } as const
  const placeBeside = (
    anchor: ReturnType<typeof buttonAt>,
    avoid: ReturnType<typeof elementAt>,
    size = SIZE
  ) => placeNear(anchor, size, SCREEN, above, avoid)

  it('重ならなければ、いつもの場所に置く', () => {
    const [button, element] = [buttonAt(400, 300), elementAt(400, 352)]
    expect(placeBeside(button, element)).toEqual(place(button, above))
  })

  it('要素の下にあるバーから上に開くと重なるときは、下に開く', () => {
    expect(placeBeside(buttonAt(400, 204), elementAt(400, 60))).toEqual({ left: 330, top: 256 })
  })

  it('上に入りきらず、下では重なるときは、近い方の横に置く', () => {
    // ボタンが要素の左寄りにあれば左、右寄りにあれば右
    expect(placeBeside(buttonAt(380, 80), elementAt(400, 132))).toEqual({ left: 188, top: 132 })
    expect(placeBeside(buttonAt(520, 80), elementAt(400, 132))).toEqual({ left: 572, top: 132 })
  })

  it('近い方の横に入りきらなければ、反対の横に置く', () => {
    expect(placeBeside(buttonAt(80, 80), elementAt(100, 132)).left).toBe(272)
    expect(placeBeside(buttonAt(900, 80), elementAt(820, 132)).left).toBe(608)
  })

  it('横にも入りきらない幅の要素では、要素の下に置く', () => {
    expect(placeBeside(buttonAt(400, 80), elementAt(100, 132, 800, 200))).toEqual({
      left: 330,
      top: 344,
    })
  })

  it('要素の下にあるバーでは、バーを隠してまで要素の下には置かない', () => {
    const [button, element] = [buttonAt(400, 700), elementAt(50, 100, 900, 560)]
    expect(placeBeside(button, element)).toEqual(place(button, above))
  })

  it('ボタンと同じ高さに重なるときは、ボタンも隠さない所まで横へよける', () => {
    const tall = { width: 200, height: 600 }
    // 要素の右端は 460、ボタンの右端は 500
    expect(placeBeside(buttonAt(440, 500), elementAt(400, 100, 60), tall)).toEqual({
      left: 512,
      top: 8,
    })
    // 要素の左端は 320、ボタンの左端は 300
    expect(placeBeside(buttonAt(300, 500), elementAt(320, 100, 300), tall)).toEqual({
      left: 88,
      top: 8,
    })
  })

  it('どこにも空いていなければ、いつもの場所に置く', () => {
    const [button, element] = [buttonAt(400, 60), elementAt(-50, -50, 1100, 900)]
    expect(placeBeside(button, element)).toEqual(place(button, above))
  })
})

describe('getViewBounds（見えている範囲）', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('端末のキーボードが出ている間は、その分だけ狭くなる', () => {
    vi.stubGlobal('visualViewport', { offsetLeft: 0, offsetTop: 40, width: 390, height: 500 })
    expect(getViewBounds()).toEqual({ left: 0, top: 40, right: 390, bottom: 540 })
  })
})
