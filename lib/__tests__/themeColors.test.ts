import { describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { contrastBetween, readRgba, type Rgba } from '../colorUtils'
import { applyProperty } from '../editor/applyProperty'
import { adjustDefaultTextColors } from '../editor/autoTextColor'
import { convertColorBefore } from '../editor/legacyThemeColors'
import { LINE_STROKE, SHAPE_FILL, SHAPE_STROKE, type Theme } from '../editor/palette'
import { createBoxShape, createLinear, type DrawStyle } from '../editor/shapeFactory'
import { BASIC_SWATCHES, TRANSPARENT } from '../editor/swatches'
import { applyThemeColors } from '../editor/themeColors'
import { setLabel } from '../label/shapeLabel'
import { DARK_CANVAS_BG, LIGHT_CANVAS_BG } from '../slices/themeSlice'
import { createTextObject } from '../text/textObject'

setupCanvasContext()

const BOARDS = { light: LIGHT_CANVAS_BG, dark: DARK_CANVAS_BG }
const OTHER = { light: 'dark', dark: 'light' } as const
const TONES: Theme[] = ['light', 'dark']
const defaults = { fill: '', stroke: '', strokeWidth: 2, textFill: '', stickyColor: '#FEF3B5' }
const styleOf = (theme: Theme): DrawStyle => ({ defaults, theme })
const BOX = { left: 0, top: 0, width: 200, height: 100 }

const rgb = (color: unknown): Rgba => readRgba(color)!
const contrast = (a: unknown, b: unknown): number => contrastBetween(rgb(a), rgb(b))
const boardOf = (...objects: fabric.Object[]) =>
  ({ getObjects: () => objects }) as unknown as fabric.StaticCanvas
const switchTo = (background: string, ...objects: fabric.Object[]) =>
  applyThemeColors(boardOf(...objects), background, false)

const shape = (tone: Theme, fill?: string, stroke?: string, box = BOX): fabric.Object => {
  const obj = createBoxShape('rectangle', box, styleOf(tone))
  if (fill) applyProperty(obj, 'fill', fill, tone)
  if (stroke) applyProperty(obj, 'stroke', stroke, tone)
  return obj
}
const arrow = (tone: Theme, stroke?: string): fabric.Object => {
  const obj = createLinear('arrow', { x: 40, y: 40 }, { x: 120, y: 60 }, styleOf(tone))
  if (stroke) applyProperty(obj, 'stroke', stroke, tone)
  return obj
}
const text = (tone: Theme, fill: string): fabric.Textbox =>
  createTextObject({ x: 20, y: 20 }, { fill, fontSize: 20, theme: tone }, { text: '字' })
const photo = (): fabric.Object => new fabric.Image('', { ...BOX })
const labelOf = (obj: fabric.Object) => obj.data?.label?.fill

const colors = BASIC_SWATCHES.map((s) => s.value).filter((value) => value !== TRANSPARENT)

describe.each(TONES)('選んだ色を、もう片方の明るさのボードで見せる（%s で選ぶ）', (tone) => {
  const from = BOARDS[tone]
  const to = BOARDS[OTHER[tone]]

  it.each(colors)(
    '%s の線・矢印・文字は、見えていたものが見えなくならず、戻すと同じ色',
    (value) => {
      const objects = [
        shape(tone, TRANSPARENT, value),
        arrow(tone, value),
        text(tone, value),
        shape(tone, TRANSPARENT),
      ]
      setLabel(objects[3], { text: '字' })
      applyProperty(objects[3], 'textFill', value, tone)
      const read = () => [
        objects[0].stroke,
        objects[1].stroke,
        objects[2].fill,
        labelOf(objects[3]),
        objects[0].fill,
      ]
      for (let i = 0; i < 3; i += 1) {
        switchTo(to, ...objects)
        expect(objects[1].fill).toBe(objects[1].stroke)
        read()
          .slice(0, 4)
          .forEach((shown) => {
            expect(contrast(shown, to)).toBeGreaterThanOrEqual(2.98)
          })
        expect(objects[0].fill).toBe(TRANSPARENT)
        switchTo(from, ...objects)
        expect(read()).toEqual([value, value, value, value, TRANSPARENT])
      }
    }
  )

  it.each(colors)('%s の塗りは、戻すと同じ色で、ボードに近いうすい色だけが変わる', (value) => {
    const obj = shape(tone, value)
    switchTo(to, obj)
    const isPale = contrast(value, from) < 2
    const isChanged = obj.fill !== value
    if (!isPale) expect(isChanged).toBe(false)
    // 変わった色は、もう片方のボードにもなじむ
    if (isChanged) expect(contrast(obj.fill, to)).toBeLessThan(2)
    switchTo(from, obj)
    expect(obj.fill).toBe(value)
  })

  it('はじめの色は、明るさごとに決めた対の色にする', () => {
    const [rect, line] = [shape(tone), arrow(tone)]
    switchTo(to, rect, line)
    const other = OTHER[tone]
    expect([rect.fill, rect.stroke, line.stroke, line.fill]).toEqual([
      SHAPE_FILL[other],
      SHAPE_STROKE[other],
      LINE_STROKE[other],
      LINE_STROKE[other],
    ])
    switchTo(from, rect, line)
    expect([rect.fill, line.stroke]).toEqual([SHAPE_FILL[tone], LINE_STROKE[tone]])
  })
})

describe('変えない色と、変え方の細かい決まり', () => {
  it('鮮やかな塗りと濃い塗りは、そのまま', () => {
    const vivid = ['#E5484D', '#F2C230', '#3BA55D', '#2E7DE1', '#8058D5', '#57575C', '#1B4C94']
    vivid.forEach((fill) => {
      const obj = shape('light', fill)
      switchTo(DARK_CANVAS_BG, obj)
      expect(obj.fill).toBe(fill)
    })
  })

  it('黒い線は白に、白い線は黒に近い色になる', () => {
    const [black, white] = [arrow('light', '#000000'), arrow('dark', '#FFFFFF')]
    switchTo(DARK_CANVAS_BG, black)
    switchTo(LIGHT_CANVAS_BG, white)
    expect(contrast(black.stroke, '#FFFFFF')).toBeLessThan(1.2)
    expect(contrast(white.stroke, '#000000')).toBeLessThan(1.5)
  })

  it('半透明の色は、透け具合を保つ', () => {
    const obj = shape('light', 'rgba(255, 255, 255, 0.4)', 'rgba(0, 0, 0, 0.5)')
    switchTo(DARK_CANVAS_BG, obj)
    expect([rgb(obj.fill).a, rgb(obj.stroke).a]).toEqual([0.4, 0.5])
  })

  it('図形の上の文字と線は、ボードではなく、その図形の塗りの上で読めるようにする', () => {
    const paper = shape('light', '#F2C230')
    const objects = [paper, text('light', '#1B4C94'), arrow('light', '#1B4C94')]
    switchTo(DARK_CANVAS_BG, ...objects)
    // 後ろの黄色は変わらないため、文字も線も変えない
    expect([objects[1].fill, objects[2].stroke]).toEqual(['#1B4C94', '#1B4C94'])
    setLabel(paper, { text: '字' })
    applyProperty(paper, 'textFill', '#1B4C94', 'light')
    switchTo(DARK_CANVAS_BG, ...objects)
    expect(labelOf(paper)).toBe('#1B4C94')
  })

  it('後ろの図形の塗りが変わったら、変わった後の色の上で読めるようにする', () => {
    const paper = shape('light', '#C7E0FB')
    setLabel(paper, { text: '字' })
    applyProperty(paper, 'textFill', '#1B4C94', 'light')
    const note = text('light', '#1B4C94')
    switchTo(DARK_CANVAS_BG, paper, note)
    expect(paper.fill).not.toBe('#C7E0FB')
    expect(contrast(note.fill, paper.fill)).toBeGreaterThan(3)
    expect(contrast(labelOf(paper), paper.fill)).toBeGreaterThan(3)
  })

  it('写真に丸ごと載っているものは変えない', () => {
    const image = photo()
    const objects = [image, arrow('light', '#1B4C94'), shape('light'), text('light', '#1B4C94')]
    objects[2].set({ left: 10, top: 10, width: 40, height: 20 })
    switchTo(DARK_CANVAS_BG, ...objects)
    expect([objects[1].stroke, objects[2].fill, objects[3].fill]).toEqual([
      '#1B4C94',
      SHAPE_FILL.light,
      '#1B4C94',
    ])
  })

  it('付箋の色は変えない', () => {
    const sticky = createBoxShape('sticky', BOX, styleOf('light'))
    applyProperty(sticky, 'fill', '#FFFFFF', 'light')
    switchTo(DARK_CANVAS_BG, sticky)
    expect(sticky.fill).toBe('#FFFFFF')
  })

  it('塗りだけを選び直しても、線の色を選んだときの明るさは変わらない', () => {
    const obj = shape('light')
    switchTo(DARK_CANVAS_BG, obj)
    applyProperty(obj, 'fill', '#1B4C94', 'dark')
    expect(obj.stroke).toBe(SHAPE_STROKE.dark)
    switchTo(LIGHT_CANVAS_BG, obj)
    expect([obj.fill, obj.stroke]).toEqual(['#1B4C94', SHAPE_STROKE.light])
  })

  it('グループの中の要素を塗り替えても、選んだ色に戻る', () => {
    const [a, b] = [shape('light', '#FBD0CE'), arrow('light', '#9F1F27')]
    const group = new fabric.Group([a, b])
    switchTo(DARK_CANVAS_BG, group)
    applyProperty(group, 'fill', '#22374C', 'dark')
    applyProperty(group, 'stroke', '#FBD0CE', 'dark')
    switchTo(LIGHT_CANVAS_BG, group)
    expect(contrast(b.stroke, LIGHT_CANVAS_BG)).toBeGreaterThan(3)
    switchTo(DARK_CANVAS_BG, group)
    expect([a.fill, a.stroke, b.fill, b.stroke]).toEqual([
      '#22374C',
      '#FBD0CE',
      '#FBD0CE',
      '#FBD0CE',
    ])
  })
})

describe('白・黒の文字は、自動の側に任せる', () => {
  const run = (background: string, ...objects: fabric.Object[]) => {
    applyThemeColors(boardOf(...objects), background, true)
    adjustDefaultTextColors(boardOf(...objects), background)
  }

  it('明暗を切り替えても、灰色にならず、白か黒になる', () => {
    const obj = text('light', '#000000')
    run(DARK_CANVAS_BG, obj)
    expect(obj.fill).toBe('#ffffff')
    run(LIGHT_CANVAS_BG, obj)
    expect(obj.fill).toBe('#000000')
  })

  it('後ろの図形に合わせて白くなった文字も、自動のまま扱う', () => {
    const [paper, obj] = [shape('light', '#1B4C94'), text('light', '#000000')]
    run(LIGHT_CANVAS_BG, paper, obj)
    expect(obj.fill).toBe('#ffffff')
    run(DARK_CANVAS_BG, paper, obj)
    expect(obj.fill).toBe('#ffffff')
    run(LIGHT_CANVAS_BG, obj)
    expect(obj.fill).toBe('#000000')
  })

  it('自動をオフにしても、いま見えている色から変わらない', () => {
    const [paper, obj] = [shape('light', '#1B4C94'), text('light', '#000000')]
    run(LIGHT_CANVAS_BG, paper, obj)
    switchTo(LIGHT_CANVAS_BG, paper, obj)
    expect(obj.fill).toBe('#ffffff')
  })
})

describe('前の版で保存したボード', () => {
  const legacy = (data: object, options: fabric.IRectOptions) =>
    new fabric.Rect({ ...BOX, strokeWidth: 2, data: { id: 'a', ...data }, ...options })
  it('前の計算で変わった色のままでも、選んだ色に戻る', () => {
    const data = { baseFill: '#FFD9B0', baseStroke: '#9F1F27', baseTheme: 'light' }
    const fill = convertColorBefore('#FFD9B0', 'dark')
    expect(fill).not.toBe('#FFD9B0')
    const obj = legacy(data, { fill, stroke: '#9F1F27' })
    switchTo(LIGHT_CANVAS_BG, obj)
    expect([obj.fill, obj.stroke]).toEqual(['#FFD9B0', '#9F1F27'])
  })

  it('控えた色が古いときは、いま見えている色を、選んだ色とみなす', () => {
    const data = { baseFill: '#FCE7F3', baseStroke: '#57575C', baseTheme: 'light' }
    const obj = legacy(data, { fill: '#2E7DE1', stroke: '#57575C' })
    switchTo(DARK_CANVAS_BG, obj)
    expect([obj.fill, obj.stroke]).toEqual(['#2E7DE1', SHAPE_STROKE.dark])
    switchTo(LIGHT_CANVAS_BG, obj)
    expect([obj.fill, obj.stroke]).toEqual(['#2E7DE1', '#57575C'])
  })

  it('塗りのトークンで明るさだけが書き換わっていた線も、はじめの色なら対の色に直る', () => {
    const data = { baseFill: '#123456', baseStroke: '#57575C', baseTheme: 'dark' }
    const obj = legacy(data, { fill: '#123456', stroke: '#B4B4BA' })
    switchTo(LIGHT_CANVAS_BG, obj)
    expect(obj.stroke).toBe('#57575C')
  })

  it('明るさを残していない色は、変えない', () => {
    const obj = legacy({ baseFill: '#FFFFFF' }, { fill: '#112233', stroke: '#445566' })
    switchTo(DARK_CANVAS_BG, obj)
    switchTo(LIGHT_CANVAS_BG, obj)
    expect([obj.fill, obj.stroke]).toEqual(['#112233', '#445566'])
  })

  it('灰色になってしまった文字も、選んだ色が黒なら、自動で白・黒になる', () => {
    const note = new fabric.Textbox('字', {
      fill: convertColorBefore('#000000', 'dark'),
      data: { id: 't', baseFill: '#000000', baseTheme: 'light' },
    })
    applyThemeColors(boardOf(note), LIGHT_CANVAS_BG, true)
    adjustDefaultTextColors(boardOf(note), LIGHT_CANVAS_BG)
    expect(note.fill).toBe('#000000')
  })
})
