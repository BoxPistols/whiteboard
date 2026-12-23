import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { panelWidthCss, shownPanelWidth, toPanelWidth } from '../editor/panelWidth'

const setTextSize = (size: string) => {
  document.documentElement.style.fontSize = size
}

beforeEach(() => {
  window.innerWidth = 1440
})
afterEach(() => setTextSize(''))

describe('左右のパネルの幅', () => {
  it('文字の大きさに合わせて広がり、画面の幅の4割で止まる', () => {
    expect(panelWidthCss(240)).toBe('min(15rem, 40vw)')
  })

  it('画面上の長さは、標準の文字の大きさのときの値に直して持つ', () => {
    setTextSize('16px')
    expect(toPanelWidth(300)).toBe(300)
    setTextSize('32px')
    expect(toPanelWidth(500)).toBe(250)
  })

  it('広げられる上限より先へつまんでも、見えている幅の値になる', () => {
    setTextSize('32px')
    expect(toPanelWidth(900)).toBe(288)
    expect(shownPanelWidth(400)).toBe(288)
    expect(shownPanelWidth(240)).toBe(240)
  })
})
