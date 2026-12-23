// パネルの中のフォーカスが消えると、次の Tab はボードの操作（次の要素を選ぶ）になり、
// キーだけではパネルに戻れなくなる。消える前に、近くのボタンへ移すために使う

// キーで操作しているか。マウスや指で押しただけのフォーカスは含めない
export const isKeyboardFocus = (): boolean => !!document.activeElement?.matches(':focus-visible')

export const focusMenuButton = (root: Element | null | undefined): void =>
  root?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus()
