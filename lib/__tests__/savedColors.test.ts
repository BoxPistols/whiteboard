import { describe, it, expect } from 'vitest'
import { loadSavedColors, rememberColor } from '../editor/savedColors'
import { BASIC_SWATCHES } from '../editor/swatches'

// 見本に無い色を n 個作る（#101010, #111111, …）
const createColors = (n: number): string[] =>
  Array.from({ length: n }, (_, i) => `#${(16 + i).toString(16).repeat(3)}`)

const recent = (): string[] => loadSavedColors().recent
const registered = (): string[] => loadSavedColors().registered

describe('最近使った色', () => {
  it('使った色が、新しい順に並ぶ', () => {
    rememberColor('#101010')
    rememberColor('#121212')
    expect(recent()).toEqual(['#121212', '#101010'])
  })

  it('同じ色を使い直すと、増えずに先頭へ移る（大文字と小文字は区別しない）', () => {
    rememberColor('#ABCABC')
    rememberColor('#101010')
    rememberColor('#abcabc')
    expect(recent()).toEqual(['#abcabc', '#101010'])
  })

  it('覚えるのは新しい7色まで', () => {
    const colors = createColors(8)
    colors.forEach(rememberColor)
    expect(recent()).toEqual([...colors].reverse().slice(0, 7))
  })

  it('見本にある色と、色が無いときは覚えず、前の色も押し出さない', () => {
    const colors = createColors(7)
    colors.forEach(rememberColor)
    BASIC_SWATCHES.forEach((s) => rememberColor(s.value.toLowerCase()))
    rememberColor('')
    expect(recent()).toEqual([...colors].reverse())
  })
})

describe('以前の版で登録した色', () => {
  it('カスタムカラーとお気に入りを、登録した順に出す。同じ色は1つにまとめる', () => {
    localStorage.setItem('custom-colors', JSON.stringify(['#202020', { value: '#AAABBB' }]))
    localStorage.setItem(
      'favorite-colors',
      JSON.stringify([
        { name: '薄墨', value: '#222222' },
        { name: '灰', value: '#aaabbb' },
      ])
    )
    expect(registered()).toEqual(['#202020', '#AAABBB', '#222222'])
  })

  it('数が多くても、ほかの色をいくつ使った後でも、すべて出す', () => {
    const colors = createColors(20)
    localStorage.setItem('custom-colors', JSON.stringify(colors))
    ;['#abc001', '#abc002', '#abc003', '#abc004', '#abc005', '#abc006', '#abc007'].forEach(
      rememberColor
    )
    expect(registered()).toEqual(colors)
    expect(recent()).toHaveLength(7)
  })

  it('壊れた保存内容は、無いものとして扱う', () => {
    localStorage.setItem('twb-recent-colors', '{broken')
    localStorage.setItem('custom-colors', JSON.stringify([null, 3, { value: 5 }, '#202020']))
    localStorage.setItem('favorite-colors', JSON.stringify({ value: '#212121' }))
    expect(loadSavedColors()).toEqual({ recent: [], registered: ['#202020'] })
  })
})
