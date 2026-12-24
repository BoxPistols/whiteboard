import { describe, expect, it } from 'vitest'
import { STICKY_COLORS } from '../editor/sticky'
import { describeColor } from '../editor/swatches'

describe('describeColor（色を言葉で表す）', () => {
  it.each([
    ['見本にある色は、見本の名前', '#e5484d', '赤'],
    ['見本に無い色は、番号', '#123456', '#123456'],
    ['何も塗らない', 'transparent', '透明'],
    ['半透明は、不透明度を添える', 'rgba(229, 72, 77, 0.5)', '赤 50%'],
    ['選んだ要素ごとに違う', undefined, '混在'],
  ])('%s', (_, color, expected) => expect(describeColor(color)).toBe(expected))

  it('付箋では、付箋の色の名前で呼ぶ', () => {
    expect(describeColor('#FEF3B5', STICKY_COLORS)).toBe('黄')
    expect(describeColor('#FEF3B5')).toBe('淡い黄')
  })
})
