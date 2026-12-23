import { afterEach, describe, expect, it } from 'vitest'
import { focusNeighbor } from '../dom/focusReturn'

const row = (name: string) =>
  `<li><button>${name}</button><input aria-label="${name}の名前" /></li>`
const show = (html: string) => (document.body.innerHTML = html)
const rowOf = (name: string) =>
  [...document.querySelectorAll('li')].find((li) => li.textContent === name)
const focused = () =>
  document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent

afterEach(() => show(''))

describe('キーで行を消したときの、次の場所', () => {
  it('次の行へ、最後の行なら前の行へ移る', () => {
    show(`<ul>${row('A')}${row('B')}${row('C')}</ul>`)
    focusNeighbor(rowOf('B'), 'button')
    expect(focused()).toBe('C')
    focusNeighbor(rowOf('C'), 'input')
    expect(focused()).toBe('Bの名前')
  })

  it('ほかに行が無ければ、区画の見出しのボタンへ移る', () => {
    show(`<section><h3>色</h3><button>追加</button><ul>${row('A')}</ul></section>`)
    focusNeighbor(rowOf('A'), 'button')
    expect(focused()).toBe('追加')
  })

  it('区画にも無ければ、パネルの最初の部品へ移る。消える行の中には移らない', () => {
    show(`<aside><button>部品</button><section><ul>${row('A')}</ul></section></aside>`)
    focusNeighbor(rowOf('A'), 'input')
    expect(focused()).toBe('A')
  })
})
