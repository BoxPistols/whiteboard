import { describe, it, expect } from 'vitest'
import { evaluate } from '../dom/evaluate'

describe('evaluate（数値欄に打った式の計算）', () => {
  it.each([
    ['120', 120],
    ['12.5', 12.5],
    ['.5', 0.5],
    ['-8', -8],
    ['+8', 8],
  ])('数だけの「%s」は、その値になる', (input, expected) => {
    expect(evaluate(input)).toBe(expected)
  })

  it.each([
    ['2+3*4', 14],
    ['10-6/2', 7],
    ['3*-2', -6],
  ])('「%s」は、掛け算と割り算を先に計算する', (input, expected) => {
    expect(evaluate(input)).toBe(expected)
  })

  it.each([
    ['10-3-2', 5],
    ['100/5/2', 10],
  ])('「%s」は、左から順に計算する', (input, expected) => {
    expect(evaluate(input)).toBe(expected)
  })

  it.each([
    ['(40+8)/2', 24],
    ['2*((1+2)*3)', 18],
    ['-(4+1)', -5],
  ])('「%s」は、かっこの中を先に計算する', (input, expected) => {
    expect(evaluate(input)).toBe(expected)
  })

  it.each([
    ['12px', 12],
    ['50%', 50],
    ['45°', 45],
    ['8 PX', 8],
    ['40 * 2 px', 80],
  ])('「%s」は、末尾の単位と空白を無視する', (input, expected) => {
    expect(evaluate(input)).toBe(expected)
  })

  it.each([
    ['１２０', 120],
    ['４０×２', 80],
    ['１００÷４', 25],
    ['１０ー３', 7],
    ['１０−３', 7],
    ['（１＋２）＊３', 9],
    ['１．５', 1.5],
  ])('全角の「%s」も計算できる', (input, expected) => {
    expect(evaluate(input)).toBe(expected)
  })

  it.each(['5/0', '0/0', '1/(2-2)'])('0 で割る「%s」は、値にしない', (input) => {
    expect(evaluate(input)).toBeNull()
  })

  it.each([
    '',
    ' ',
    'abc',
    '12+',
    '*3',
    '2**3',
    '(1+2',
    '1+2)',
    '(40+8]',
    '()',
    '1.2.3',
    '1,000',
    '12px3',
    'Infinity',
  ])('読み取れない「%s」は、値にしない', (input) => {
    expect(evaluate(input)).toBeNull()
  })
})
