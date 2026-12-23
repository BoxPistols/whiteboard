// キーで行を消すと、フォーカスが画面の先頭へ戻ってしまう。続けて操作できるよう、
// 次の行、前の行、行が無くなるなら区画の見出しの順に探し、その中の target へ移す
export const focusNeighbor = (row: Element | null | undefined, target: string): void => {
  const next = row?.nextElementSibling ?? row?.previousElementSibling ?? row?.closest('section')
  next?.querySelector<HTMLElement>(target)?.focus()
}
