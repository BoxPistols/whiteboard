import { describe, expect, it } from 'vitest'
import {
  contrastBetween,
  formatRgba,
  fromOklch,
  hexToRgb,
  isDarkColor,
  mixOver,
  readRgba,
  rgbToHex,
  toOklch,
  type Rgba,
} from '../colorUtils'

const color = (text: string): Rgba => readRgba(text)!

describe('色の読み書き', () => {
  it('HEX と RGB を行き来する', () => {
    expect(hexToRgb('#FFFFFF')).toEqual({ r: 255, g: 255, b: 255 })
    expect(hexToRgb('#FF0000')).toEqual({ r: 255, g: 0, b: 0 })
    expect(rgbToHex(255, 0, 0)).toBe('#FF0000')
    expect(rgbToHex(0, 0, 0)).toBe('#000000')
  })

  it('保存されている色の書き方を、どれも読む', () => {
    expect(color('#0af')).toEqual({ r: 0, g: 170, b: 255, a: 1 })
    expect(color('#00AAFF80').a).toBeCloseTo(0.5, 1)
    expect(color('rgba(1, 2, 3, 0.4)')).toEqual({ r: 1, g: 2, b: 3, a: 0.4 })
    expect(color('rgb(1,2,3)')).toEqual({ r: 1, g: 2, b: 3, a: 1 })
    expect(['', 'transparent', 'red', null, undefined].map(readRgba)).toEqual(Array(5).fill(null))
  })

  it('半透明の色は、透け具合も書き出す', () => {
    expect(formatRgba(color('#123456'))).toBe('#123456')
    expect(formatRgba({ ...color('#123456'), a: 0.5 })).toBe('rgba(18, 52, 86, 0.5)')
  })
})

describe('明るさと差', () => {
  it('白と黒の差は 21、同じ色の差は 1', () => {
    expect(contrastBetween(color('#FFFFFF'), color('#000000'))).toBeCloseTo(21)
    expect(contrastBetween(color('#2E7DE1'), color('#2E7DE1'))).toBe(1)
  })

  it('半透明の色を重ねた後の明るさが分かる', () => {
    const [white, black] = [color('#FFFFFF'), color('#000000')]
    expect(mixOver({ ...black, a: 0.5 }, white)).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 })
    expect(mixOver(null, white)).toEqual(white)
    expect([white, black].map(isDarkColor)).toEqual([false, true])
  })
})

describe('明るさの感じ方が均一な色（oklch）', () => {
  it('行き来しても同じ色に戻る', () => {
    const colors = ['#000000', '#FFFFFF', '#E5484D', '#2E7DE1', '#FEF3B5', '#806000', '#9B9BA1']
    expect(colors.map((c) => formatRgba(fromOklch(toOklch(color(c)))))).toEqual(colors)
  })

  it('画面に出せない鮮やかさは、明るさを保って落とす', () => {
    const blue = toOklch(color('#1B4C94'))
    const pale = toOklch(fromOklch({ ...blue, l: 0.95 }))
    expect(pale.l).toBeCloseTo(0.95, 1)
    expect(pale.c).toBeLessThan(blue.c)
    expect(pale.h).toBeCloseTo(blue.h, 1)
  })
})
