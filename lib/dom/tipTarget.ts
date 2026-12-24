const TIP_SELECTOR = '[data-tip]'

// その場所にある、説明の付いた部品（ボタンの中の絵を指していても、ボタンを返す）
export const tipTargetOf = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(TIP_SELECTOR) : null
