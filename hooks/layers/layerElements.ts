import { focusBoard } from '@/lib/dom/focus'

// 一覧の行の要素とレイヤーを、行に付けた data-layer-id で対応付ける
const ROW_SELECTOR = '[data-layer-id]'

const rowElementAt = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(ROW_SELECTOR) : null

export const layerIdAt = (target: EventTarget | null): string | null =>
  rowElementAt(target)?.dataset.layerId ?? null

export const findRowElement = (list: HTMLElement | null, id: string): HTMLElement | undefined =>
  [...(list?.querySelectorAll<HTMLElement>(ROW_SELECTOR) ?? [])].find(
    (row) => row.dataset.layerId === id
  )

// 行の上端から、ポインターまでの割合
export const ratioInRow = (e: React.MouseEvent): number => {
  const box = rowElementAt(e.target)?.getBoundingClientRect()
  return box ? (e.clientY - box.top) / box.height : 0
}

// マウスで操作した後は、行にフォーカスを残さない（続けて押す Delete や矢印を、ボードの操作にするため）
export const releaseFocus = (): void => {
  if (layerIdAt(document.activeElement)) focusBoard()
}
