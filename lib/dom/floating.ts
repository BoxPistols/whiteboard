// 開いているメニューや小窓に付ける印。開いた順に body の末尾へ並ぶ
export const FLOATING_ATTRIBUTE = 'data-floating'
const SELECTOR = `[${FLOATING_ATTRIBUTE}]`

// いちばん手前に開いているものか（Esc は、手前のものから順に閉じる）
export const isTopFloating = (element: HTMLElement | null): boolean => {
  const all = document.querySelectorAll(SELECTOR)
  return all[all.length - 1] === element
}

// 開いているメニューや小窓の中にあるか
export const isInFloating = (target: EventTarget | null): boolean =>
  target instanceof Element && !!target.closest(SELECTOR)

// target が、element より後から開いたもののうち、selector に合うものの中にあるか
const isInLater = (
  element: HTMLElement | null,
  target: EventTarget | null,
  selector: string
): boolean => {
  const container = target instanceof Element ? target.closest(selector) : null
  if (!element || !container || container === element) return false
  return !!(element.compareDocumentPosition(container) & Node.DOCUMENT_POSITION_FOLLOWING)
}

// target が、element の中から開いたもの（あとから開いたもの）の中にあるか
export const isInNestedFloating = (element: HTMLElement | null, target: EventTarget | null) =>
  isInLater(element, target, SELECTOR)

// target が、element を開いた後に出した、画面を覆う表示の中にあるか
export const isInLaterModal = (element: HTMLElement | null, target: EventTarget | null) =>
  isInLater(element, target, '[aria-modal="true"]')
