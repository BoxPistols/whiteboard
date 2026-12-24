import { flushSync } from 'react-dom'
import { isInFloating } from './floating'
import { getFocusables } from './focus'

// キーで操作していた部品が消えると、続けて押す Tab や Delete がボードの操作になり、
// キーだけでは元の場所に戻れなくなる。近くの部品へ移して、続きから操作できるようにする

// キーで操作しているか。マウスや指で押しただけのフォーカスは含めない
export const isKeyboardFocus = (): boolean => !!document.activeElement?.matches(':focus-visible')

// パネルや、開いた小窓の中をキーで操作しているか。レイヤーの行は、ボードの要素そのものを指すため含めない
export const isInPanelByKey = (target: EventTarget | null): boolean =>
  isKeyboardFocus() &&
  target instanceof Element &&
  (!!target.closest('aside') || isInFloating(target)) &&
  !target.closest('[role="treeitem"]')

// メニューを開くボタン。操作がメニューにまとまっている行の戻り先
export const MENU_BUTTON = '[aria-haspopup="menu"]'

export const focusMenuButton = (root: Element | null | undefined): void =>
  root?.querySelector<HTMLElement>(MENU_BUTTON)?.focus()

// 行を消す前に呼ぶ。次の行、前の行、区画の見出しの順に target を探して移る。
// どこにも無ければ、パネルの最初の部品へ移る
export const focusNeighbor = (row: Element | null | undefined, target: string): void => {
  if (!row) return
  const places = [row.nextElementSibling, row.previousElementSibling, row.closest('section')]
  const next = places
    .flatMap((place) => [...(place?.querySelectorAll<HTMLElement>(target) ?? [])])
    .find((el) => !row.contains(el))
  const panel = row.closest<HTMLElement>('section, aside, [role="dialog"]')
  ;(next ?? (panel && getFocusables(panel)[0]))?.focus()
}

// 押したボタンが、結果と入れ替わりに消えるときに使う。キーで押したときは、
// 出てきた中身の最初の部品（root の中）へ移る。detail は、キーで押したとき 0 になる
export const runAndFocusResult = (
  detail: number,
  root: HTMLElement | null | undefined,
  action: () => void
): void => {
  flushSync(action)
  if (detail === 0 && root) getFocusables(root)[0]?.focus()
}
