// 文字を打ち込む欄（この間は、1文字キーのショートカットを止める）
const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'url',
  'tel',
  'email',
  'password',
  'number',
  'date',
  'time',
])
// Space や Enter を、要素自身の操作に使う部品
const ACTIVATABLE = [
  'button',
  'a[href]',
  'summary',
  'input',
  '[role="button"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="menuitemcheckbox"]',
  '[role="tab"]',
  '[role="option"]',
  '[role="switch"]',
  '[role="treeitem"]',
].join(',')

const elementOf = (target: EventTarget | null): HTMLElement | null =>
  target instanceof HTMLElement ? target : null

export const isTypingTarget = (target: EventTarget | null): boolean => {
  const el = elementOf(target)
  if (!el) return false
  if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(el.type)
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

export const isActivatableTarget = (target: EventTarget | null): boolean =>
  !!elementOf(target)?.closest(ACTIVATABLE)

// ボードの文字を書いている間だけ、fabric が body の直下に置く入力欄
const BOARD_INPUT = '[data-fabric-hiddentextarea]'
const MODAL = '[aria-modal="true"]'

// フォーカスをボードへ返し、続けて押すキーがボードに効くようにする。
// 文字を書いている途中なら、書き続けられるよう、その入力欄へ戻す
export const focusBoard = (): void => {
  // 画面を覆う表示の中で押したときは、背後の入力欄へは移さない
  const isCovered = !!document.querySelector(MODAL)
  const input = isCovered ? null : document.querySelector<HTMLElement>(BOARD_INPUT)
  if (input) input.focus({ preventScroll: true })
  else elementOf(document.activeElement)?.blur()
}
