import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fabric } from 'fabric'
import { boxToScreen } from '../canvas/viewport'
import { getClearArea, revealBox } from '../editor/reveal'
import type { SceneBox } from '../geometry/absolute'

let canvas: fabric.Canvas

const shift = () => canvas.viewportTransform!.slice(4)
const reveal = (box: SceneBox) => {
  revealBox(canvas, box)
  return shift()
}

// jsdom は配置を計算しないため、画面上の位置を決めておく
const addOverlay = (edge: 'top' | 'bottom' | 'float', rect: [number, number, number, number]) => {
  const el = document.createElement('div')
  el.dataset.overlay = edge
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(new DOMRect(...rect))
  document.body.append(el)
}

describe('revealBox（隠れている範囲を見える所へ動かす）', () => {
  beforeEach(() => {
    canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    vi.spyOn(canvas.getElement(), 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 800, 600)
    )
  })
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('全部が見えていれば、動かさない', () => {
    expect(reveal({ left: 100, top: 100, width: 200, height: 50 })).toEqual([0, 0])
  })

  it('端にぴったり付いているだけなら、動かさない', () => {
    expect(reveal({ left: 0, top: 550, width: 200, height: 50 })).toEqual([0, 0])
  })

  it('端からはみ出しているときは、隠れた分と少しだけ動かす', () => {
    expect(reveal({ left: 700, top: 100, width: 200, height: 50 })).toEqual([-116, 0])
  })

  it('左と上に隠れているときも同じ', () => {
    expect(reveal({ left: -50, top: -20, width: 200, height: 50 })).toEqual([66, 36])
  })

  it('すぐ外にあるものは、真ん中ではなく近い端へ出す', () => {
    expect(reveal({ left: 850, top: 100, width: 100, height: 50 })).toEqual([-166, 0])
  })

  it('遠くにあるものは、その向きだけ中央へ動かす。拡大率は変えない', () => {
    canvas.setZoom(0.5)
    revealBox(canvas, { left: 5000, top: 200, width: 200, height: 100 })
    const { left, top } = boxToScreen(canvas, { left: 5000, top: 200, width: 200, height: 100 })
    expect(left + 50).toBeCloseTo(400)
    expect(top).toBeCloseTo(100)
    expect(canvas.getZoom()).toBe(0.5)
  })

  it('画面に入りきらない大きさのものは、一部が見えていれば動かさない', () => {
    expect(reveal({ left: -100, top: -100, width: 2000, height: 2000 })).toEqual([0, 0])
  })

  it('上に浮かせた道具に隠れているときも動かす', () => {
    addOverlay('top', [8, 8, 170, 40])
    addOverlay('bottom', [0, 520, 800, 80])
    expect(getClearArea(canvas)).toEqual({ left: 0, top: 48, right: 800, bottom: 520 })
    expect(reveal({ left: 100, top: 10, width: 50, height: 20 })).toEqual([0, 54])
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    expect(reveal({ left: 100, top: 480, width: 50, height: 60 })).toEqual([0, -36])
  })

  it('開いているパネルの上にある道具は、ボードを隠していないものとして扱う', () => {
    vi.mocked(canvas.getElement().getBoundingClientRect).mockReturnValue(
      new DOMRect(240, 0, 800, 600)
    )
    addOverlay('top', [8, 8, 224, 40])
    expect(getClearArea(canvas).top).toBe(0)
  })

  describe('小窓が開いているとき', () => {
    const small = { left: 300, top: 400, width: 100, height: 60 }

    it('小窓の上へ出す', () => {
      addOverlay('top', [0, 0, 800, 48])
      addOverlay('float', [0, 350, 800, 200])
      expect(reveal(small)).toEqual([0, -126])
    })

    it('上に入りきらなければ、近い方の横へ出す', () => {
      addOverlay('float', [150, 20, 200, 500])
      expect(reveal(small)).toEqual([66, 0])
    })

    it('もう横に見えていれば、動かさない', () => {
      addOverlay('float', [0, 20, 290, 500])
      expect(reveal(small)).toEqual([0, 0])
    })

    it('小窓の中から開いた小窓も、合わせてよける', () => {
      addOverlay('float', [280, 450, 300, 60])
      addOverlay('float', [280, 200, 300, 240])
      expect(reveal(small)).toEqual([-136, 0])
    })

    it('どこにも入らない大きさのものは、動かさない', () => {
      addOverlay('float', [100, 200, 600, 300])
      expect(reveal({ left: 50, top: 150, width: 700, height: 400 })).toEqual([0, 0])
    })
  })
})
