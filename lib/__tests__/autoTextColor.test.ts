import { describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { adjustDefaultTextColors } from '../editor/autoTextColor'

const LIGHT = '#ffffff'
const DARK = '#222222'

const text = (fill = '#000000', data = {}): fabric.IText =>
  new fabric.IText('文字', { left: 10, top: 10, fill, data })
const surface = (fill: string): fabric.Rect =>
  new fabric.Rect({ left: 0, top: 0, width: 200, height: 100, fill })
const boardOf = (...objects: fabric.Object[]) =>
  ({ getObjects: () => objects }) as unknown as fabric.StaticCanvas

setupCanvasContext()

describe('文字の白・黒を、後ろの色に合わせる', () => {
  it('ボードの背景に合わせる', () => {
    const obj = text()
    expect(adjustDefaultTextColors(boardOf(obj), DARK)).toBe(true)
    expect(obj.fill).toBe('#ffffff')
    expect(adjustDefaultTextColors(boardOf(obj), DARK)).toBe(false)
    adjustDefaultTextColors(boardOf(obj), LIGHT)
    expect(obj.fill).toBe('#000000')
  })

  it('後ろに図形があれば、その塗りに合わせる', () => {
    const obj = text()
    adjustDefaultTextColors(boardOf(surface('#fff9b1'), obj), DARK)
    expect(obj.fill).toBe('#000000')
  })

  it('手前の図形や、隠した図形は見ない', () => {
    const obj = text()
    const hidden = surface('#fff9b1')
    hidden.visible = false
    adjustDefaultTextColors(boardOf(hidden, obj, surface('#fff9b1')), DARK)
    expect(obj.fill).toBe('#ffffff')
  })

  it('グループの中の文字も合わせ、描き直しの印を付ける', () => {
    const obj = text()
    const inner = new fabric.Group([surface('transparent'), obj])
    const outer = new fabric.Group([inner])
    inner.dirty = false
    outer.dirty = false
    adjustDefaultTextColors(boardOf(outer), DARK)
    expect(obj.fill).toBe('#ffffff')
    expect([obj.dirty, inner.dirty, outer.dirty]).toEqual([true, true, true])
  })

  it('グループの後ろにある図形の塗りも見る', () => {
    const obj = text()
    adjustDefaultTextColors(boardOf(surface('#fff9b1'), new fabric.Group([obj])), DARK)
    expect(obj.fill).toBe('#000000')
  })

  it('選んだ色と、トークンの色は変えない', () => {
    const chosen = text('#cc0000')
    const bound = text('#000000', { tokenRefs: { textFill: 't1' } })
    expect(adjustDefaultTextColors(boardOf(chosen, bound), DARK)).toBe(false)
    expect([chosen.fill, bound.fill]).toEqual(['#cc0000', '#000000'])
  })
})
