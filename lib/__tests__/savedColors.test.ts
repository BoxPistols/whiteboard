import { describe, it, expect } from 'vitest'
import { loadSavedColors, rememberColor } from '../editor/savedColors'
import { BASIC_SWATCHES } from '../editor/swatches'

// 見本に無い色を n 個作る（#101010, #111111, …）
const createColors = (n: number): string[] =>
  Array.from({ length: n }, (_, i) => `#${(16 + i).toString(16).repeat(3)}`)

describe('最近使った色', () => {
  it('使った色が、新しい順に並ぶ', () => {
    rememberColor('#101010')
    rememberColor('#121212')
    expect(loadSavedColors()).toEqual(['#121212', '#101010'])
  })

  it('同じ色を使い直すと、増えずに先頭へ移る（大文字と小文字は区別しない）', () => {
    rememberColor('#ABCABC')
    rememberColor('#101010')
    rememberColor('#abcabc')
    expect(loadSavedColors()).toEqual(['#abcabc', '#101010'])
  })

  it('覚えるのは新しい7色まで', () => {
    const colors = createColors(8)
    colors.forEach(rememberColor)
    expect(loadSavedColors()).toEqual([...colors].reverse().slice(0, 7))
  })

  it('見本にある色と、色が無いときは覚えず、前の色も押し出さない', () => {
    const colors = createColors(7)
    colors.forEach(rememberColor)
    BASIC_SWATCHES.forEach((s) => rememberColor(s.value.toLowerCase()))
    rememberColor('')
    expect(loadSavedColors()).toEqual([...colors].reverse())
  })

  it('以前の版で登録した色も、最近使った色の後ろに出す', () => {
    localStorage.setItem('custom-colors', JSON.stringify(['#202020', { value: '#212121' }]))
    localStorage.setItem('favorite-colors', JSON.stringify([{ name: '薄墨', value: '#222222' }]))
    rememberColor('#101010')
    expect(loadSavedColors()).toEqual(['#101010', '#202020', '#212121', '#222222'])
  })

  it('以前の版の色と同じ色は、1つにまとめる', () => {
    localStorage.setItem('custom-colors', JSON.stringify(['#AAABBB', '#202020']))
    rememberColor('#aaabbb')
    expect(loadSavedColors()).toEqual(['#aaabbb', '#202020'])
  })

  it('出すのは全部で14色まで', () => {
    localStorage.setItem('custom-colors', JSON.stringify(createColors(20)))
    expect(loadSavedColors()).toHaveLength(14)
  })

  it('壊れた保存内容は、無いものとして扱う', () => {
    localStorage.setItem('twb-recent-colors', '{broken')
    localStorage.setItem('custom-colors', JSON.stringify([null, 3, { value: 5 }, '#202020']))
    localStorage.setItem('favorite-colors', JSON.stringify({ value: '#212121' }))
    expect(loadSavedColors()).toEqual(['#202020'])
  })
})
