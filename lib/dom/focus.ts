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

const FOCUSABLE = 'a[href], button, textarea, input, select, [tabindex]'

// root の中で、いまフォーカスを受け取れる部品。画面に並ぶ順に返す
export const getFocusables = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.offsetParent !== null
  )

// 並んだ部品の間を、2つの矢印キー（前・次）と Home・End で移る。
// 端では反対の端へ回る。移るキーだったら true を返す
export const moveFocusByKey = (
  e: Pick<KeyboardEvent, 'key' | 'preventDefault'>,
  items: HTMLElement[],
  [previousKey, nextKey]: [string, string]
): boolean => {
  const index = items.indexOf(document.activeElement as HTMLElement)
  const last = items.length - 1
  const targets: Record<string, number> = {
    [nextKey]: index >= last ? 0 : index + 1,
    [previousKey]: index <= 0 ? last : index - 1,
    Home: 0,
    End: last,
  }
  if (!(e.key in targets)) return false
  e.preventDefault()
  items[targets[e.key]]?.focus()
  return true
}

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

// 押せる部品の onMouseDown に渡す（指で押したときにも届く）。
// 押した部品にフォーカスを残さず、それまで打っていた欄からも離れて、続けて押すキーをボードに効かせる
export const keepBoardFocus = (e: Pick<Event, 'preventDefault'>): void => {
  e.preventDefault()
  focusBoard()
}
