import { focusBoard } from '@/lib/dom/focus'

// 一覧の行の要素とレイヤーを、行に付けた data-layer-id で対応付ける
const ROW_SELECTOR = '[data-layer-id]'

const rowElementsOf = (list: HTMLElement | null): HTMLElement[] => [
  ...(list?.querySelectorAll<HTMLElement>(ROW_SELECTOR) ?? []),
]

export const layerIdAt = (target: EventTarget | null): string | null => {
  const row = target instanceof Element ? target.closest<HTMLElement>(ROW_SELECTOR) : null
  return row?.dataset.layerId ?? null
}

export const findRowElement = (list: HTMLElement | null, id: string): HTMLElement | undefined =>
  rowElementsOf(list).find((row) => row.dataset.layerId === id)

// 画面の高さ y にある行が、上から何番目かと、その行の上端からの割合。
// 行の高さはどれも同じ。いちばん上の行より上は、その行の上端とみなす
export const findRowAt = (list: HTMLElement, y: number): { index: number; ratio: number } => {
  const first = rowElementsOf(list)[0]?.getBoundingClientRect()
  const position = first ? Math.max(0, (y - first.top) / first.height) : 0
  const index = Math.floor(position)
  return { index, ratio: position - index }
}

// マウスで操作した後は、行にフォーカスを残さない（続けて押す Delete や矢印を、ボードの操作にするため）
export const releaseFocus = (): void => {
  if (layerIdAt(document.activeElement)) focusBoard()
}
