import { afterEach, describe, expect, it } from 'vitest'
import { keepBoardFocus } from '../dom/focus'

const add = (html: string): HTMLElement => {
  document.body.insertAdjacentHTML('beforeend', html)
  return document.body.lastElementChild as HTMLElement
}
const press = (): boolean => {
  const event = new MouseEvent('mousedown', { cancelable: true })
  keepBoardFocus(event)
  return event.defaultPrevented
}

afterEach(() => document.body.replaceChildren())

describe('ボタンをマウスや指で押したときのフォーカス', () => {
  it('ボタンには移さず、打っていた欄からも離れる', () => {
    const field = add('<input aria-label="幅" />')
    field.focus()
    expect(press()).toBe(true)
    expect(document.body).toHaveFocus()
  })

  it('ボードの文字を書いている間は、書き続けられるようにする', () => {
    const writing = add('<textarea data-fabric-hiddentextarea=""></textarea>')
    writing.focus()
    press()
    expect(writing).toHaveFocus()
  })

  it('ボードの文字を書いている途中で、ほかの欄に打ってから押したときは、書いていた文字へ戻る', () => {
    const writing = add('<textarea data-fabric-hiddentextarea=""></textarea>')
    add('<input aria-label="色番号" />').focus()
    press()
    expect(writing).toHaveFocus()
  })

  it('画面を覆う表示の中で押したときは、背後の文字へは移らない', () => {
    add('<textarea data-fabric-hiddentextarea=""></textarea>')
    const dialog = add('<div role="dialog" aria-modal="true"><input /></div>')
    dialog.querySelector('input')?.focus()
    press()
    expect(document.body).toHaveFocus()
  })
})
