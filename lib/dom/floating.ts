// 開いているメニューや小窓に付ける印。開いた順に body の末尾へ並ぶ
export const FLOATING_ATTRIBUTE = 'data-floating'
const SELECTOR = `[${FLOATING_ATTRIBUTE}]`

// いちばん手前に開いているものか（Esc は、手前のものから順に閉じる）
export const isTopFloating = (element: HTMLElement | null): boolean => {
  const all = document.querySelectorAll(SELECTOR)
  return all[all.length - 1] === element
}

// target が、element の中から開いたもの（あとから開いたもの）の中にあるか
export const isInNestedFloating = (element: HTMLElement | null, target: EventTarget | null) => {
  const floating = target instanceof Element ? target.closest(SELECTOR) : null
  if (!element || !floating || floating === element) return false
  return !!(element.compareDocumentPosition(floating) & Node.DOCUMENT_POSITION_FOLLOWING)
}
