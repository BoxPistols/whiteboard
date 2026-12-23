import { beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { createTextObject, fitTextWidth, fitTypedText } from '../text/textObject'
import { setupCanvasContext } from '@/tests/canvasContext'

const PHONE_WIDTH = 390
const DESKTOP_WIDTH = 1440
// スマートフォンの幅から、左右の余白を引いた幅
const PHONE_WRAP_WIDTH = 350

let phone: fabric.Canvas
let desktop: fabric.Canvas

// テスト環境では、どの文字も文字の大きさと同じ幅になる
const chars = (count: number) => 'あ'.repeat(count)

const createText = (canvas: fabric.Canvas, text = '', fontSize = 20): fabric.Textbox =>
  createTextObject({ x: 0, y: 0 }, { fill: '#000', fontSize, theme: 'light' }, { text, canvas })

const rewrite = (textbox: fabric.Textbox, text: string, canvas: fabric.Canvas) => {
  textbox.set({ text })
  fitTypedText(textbox, canvas)
}

setupCanvasContext()
beforeEach(() => {
  phone = new fabric.Canvas(null, { width: PHONE_WIDTH, height: 844 })
  desktop = new fabric.Canvas(null, { width: DESKTOP_WIDTH, height: 900 })
})

describe('文字を折り返す幅', () => {
  it('短い文は、書いた長さに合わせる', () => {
    expect(createText(phone, chars(3)).width).toBe(61)
  })

  it('長い文は、読みやすい幅で折り返す', () => {
    const text = createText(desktop, chars(60))
    expect(text.width).toBe(480)
    expect(text.data?.wrapWidth).toBeUndefined()
  })

  it('スマートフォンでは、画面に収まる幅で折り返す', () => {
    expect(createText(phone, chars(60)).width).toBe(PHONE_WRAP_WIDTH)
    const text = createText(phone)
    rewrite(text, chars(60), phone)
    expect(text.width).toBe(PHONE_WRAP_WIDTH)
  })

  it('大きく拡大した画面でも、数文字で折り返すほど狭くはしない', () => {
    phone.setZoom(2)
    expect(createText(phone, chars(60)).width).toBe(PHONE_WRAP_WIDTH / 2)
    phone.setZoom(8)
    expect(createText(phone, chars(60)).width).toBe(160)
  })

  it('パソコンで書いた文字は、スマートフォンで書き足しても組み直さない', () => {
    const wrapped = createText(desktop, chars(60))
    rewrite(wrapped, chars(61), phone)
    expect(wrapped.width).toBe(480)
    // 1行でも、画面より広ければその幅を保つ
    const wide = createText(desktop, chars(20))
    rewrite(wide, chars(40), phone)
    expect(wide.width).toBe(401)
  })

  it('スマートフォンで折り返した文字は、パソコンで書き足しても組み直さない', () => {
    const text = createText(phone, chars(60))
    rewrite(text, chars(61), desktop)
    expect(text.width).toBe(PHONE_WRAP_WIDTH)
  })

  it('折り返さない長さまで減らすと、いまの画面に合わせて伸びるようになる', () => {
    const text = createText(phone, chars(60))
    rewrite(text, chars(3), desktop)
    expect(text.width).toBe(61)
    expect(text.data?.wrapWidth).toBeUndefined()
    rewrite(text, chars(60), desktop)
    expect(text.width).toBe(480)
  })

  it('文字を大きくすると、折り返す幅も同じ割合で広がり、行の数は変わらない', () => {
    const text = createText(phone, chars(60))
    text.set({ fontSize: 40 })
    fitTextWidth(text)
    expect(text.width).toBe(PHONE_WRAP_WIDTH * 2)
    text.set({ fontSize: 20 })
    fitTextWidth(text)
    expect(text.width).toBe(PHONE_WRAP_WIDTH)
  })

  it('幅を決めて置いた文字は、打っても幅が変わらない', () => {
    const style = { fill: '#000', fontSize: 20, theme: 'light' } as const
    const text = createTextObject({ x: 0, y: 0 }, style, { width: 200, canvas: phone })
    rewrite(text, chars(60), phone)
    expect(text.width).toBe(200)
  })
})
